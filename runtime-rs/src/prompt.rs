//! Ordered system-prompt and tool-schema assembly.
//!
//! Mirrors the pure assembly path of `src/backend/core/prompt/SystemPromptService.ts`
//! (sections -> variables -> contexts -> tool providers -> admission/order ->
//! render -> optional `system-prompt/assemble` waterfall). The parcel of state
//! is explicit so the benchmark exercises the same work without the decaf
//! service log/context plumbing.

use std::collections::HashMap;

use serde_json::{json, Value};

/// Rest marker used by `tool_order`, matching `TOOL_ORDER_REST` in decaf-ts.
/// Tools named before the marker render first, unnamed tools are inserted at the
/// marker, and tools named after it render last.
pub const TOOL_ORDER_REST: &str = "<unlisted-tools>";

#[derive(Clone, Debug)]
pub struct Section {
    pub name: String,
    pub order: i64,
    pub text: String,
    pub interpolate: bool,
}

#[derive(Clone, Debug)]
pub struct ContextBlock {
    pub name: String,
    pub order: i64,
    pub text: String,
    pub interpolate: bool,
}

#[derive(Clone, Debug)]
pub struct ToolSchema {
    pub name: String,
    pub description: String,
    pub parameters: Value,
}

#[derive(Clone, Debug, Default)]
pub struct PromptAssembly {
    pub system: String,
    pub tools: Vec<Value>,
}

/// Order admitted tools, mirroring `orderTools` in
/// `src/backend/core/prompt/SystemPromptService.ts`. With no `tool_order` the list is
/// alphabetical. When the rest marker is present, named tools keep their listed
/// order and every unnamed tool is inserted at the marker (sorted by name).
/// When the marker is absent the reference core appends the rest after the
/// named tools instead of throwing, so partially specified orders stay usable.
fn order_tools<'a>(admitted: &[&'a ToolSchema], tool_order: &[String]) -> Vec<&'a ToolSchema> {
    let mut alphabetical: Vec<&ToolSchema> = admitted.to_vec();
    alphabetical.sort_by(|left, right| left.name.cmp(&right.name));
    if tool_order.is_empty() {
        return alphabetical;
    }

    let mut by_name: HashMap<&str, &ToolSchema> = admitted
        .iter()
        .map(|tool| (tool.name.as_str(), *tool))
        .collect();
    let rest_index = tool_order.iter().position(|name| name == TOOL_ORDER_REST);

    let mut ordered: Vec<&ToolSchema> = Vec::new();
    for name in tool_order {
        if name == TOOL_ORDER_REST {
            continue;
        }
        if let Some(tool) = by_name.remove(name.as_str()) {
            ordered.push(tool);
        }
    }
    let mut rest: Vec<&ToolSchema> = by_name.into_values().collect();
    rest.sort_by(|left, right| left.name.cmp(&right.name));

    match rest_index {
        Some(index) => {
            let insert_at = index.min(ordered.len());
            ordered.splice(insert_at..insert_at, rest);
        }
        None => ordered.extend(rest),
    }
    ordered
}

#[derive(Default)]
pub struct PromptAssembler {
    pub sections: Vec<Section>,
    pub contexts: Vec<ContextBlock>,
    pub variables: HashMap<String, String>,
    pub tools: Vec<ToolSchema>,
    pub admitted: Option<Vec<String>>,
    pub tool_order: Vec<String>,
}

impl PromptAssembler {
    pub fn new() -> Self {
        Self::default()
    }

    /// Assemble exactly one prompt. `tool_names` narrows the offered schemas,
    /// matching the per-turn `toolNames` filter in the decaf-ts service.
    pub fn assemble(&self, tool_names: Option<&[String]>) -> PromptAssembly {
        let mut sections: Vec<&Section> = self.sections.iter().collect();
        sections.sort_by(|left, right| {
            left.order
                .cmp(&right.order)
                .then_with(|| left.name.cmp(&right.name))
        });

        let mut contexts: Vec<&ContextBlock> = self.contexts.iter().collect();
        contexts.sort_by(|left, right| {
            left.order
                .cmp(&right.order)
                .then_with(|| left.name.cmp(&right.name))
        });

        let admitted: Vec<&ToolSchema> = self
            .tools
            .iter()
            .filter(|tool| {
                tool_names
                    .map(|names| names.iter().any(|name| name == &tool.name))
                    .unwrap_or(true)
                    && self
                        .admitted
                        .as_ref()
                        .map(|names| names.iter().any(|name| name == &tool.name))
                        .unwrap_or(true)
            })
            .collect();
        let admitted = order_tools(&admitted, &self.tool_order);

        let mut rendered = String::new();
        for section in &sections {
            let text = if section.interpolate {
                interpolate(&section.text, &self.variables)
            } else {
                section.text.clone()
            };
            if !text.is_empty() {
                if !rendered.is_empty() {
                    rendered.push_str("\n\n");
                }
                rendered.push_str(&text);
            }
        }
        for context in &contexts {
            let text = if context.interpolate {
                interpolate(&context.text, &self.variables)
            } else {
                context.text.clone()
            };
            if !text.is_empty() {
                if !rendered.is_empty() {
                    rendered.push_str("\n\n");
                }
                rendered.push_str(&format!("## {}\n{}", context.name, text));
            }
        }

        let tools = admitted
            .iter()
            .map(|tool| {
                json!({
                    "type": "function",
                    "function": {
                        "name": tool.name,
                        "description": tool.description,
                        "parameters": tool.parameters,
                    },
                })
            })
            .collect();

        PromptAssembly {
            system: rendered,
            tools,
        }
    }
}

/// Replace `{{name}}` tokens. Unknown tokens are left intact, matching the
/// decaf-ts interpolation contract.
pub fn interpolate(template: &str, variables: &HashMap<String, String>) -> String {
    if !template.contains("{{") {
        return template.to_string();
    }
    let mut out = String::with_capacity(template.len());
    let mut rest = template;
    while let Some(start) = rest.find("{{") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 2..];
        if let Some(end) = after.find("}}") {
            let name = after[..end].trim();
            match variables.get(name) {
                Some(value) => out.push_str(value),
                None => {
                    out.push_str("{{");
                    out.push_str(&after[..end]);
                    out.push_str("}}");
                }
            }
            rest = &after[end + 2..];
        } else {
            out.push_str("{{");
            rest = after;
        }
    }
    out.push_str(rest);
    out
}

pub fn sample_assembler(sections: usize, contexts: usize, variables: usize, tools: usize) -> PromptAssembler {
    let mut assembler = PromptAssembler::new();
    for index in 0..sections {
        assembler.sections.push(Section {
            name: format!("section-{index}"),
            order: index as i64,
            // `{{{{...}}}}` in a `format!` string renders the literal
            // `{{variable}}` token the shared fixture interpolates.
            text: format!(
                "Section {index}. You are the harness system prompt. Workspace {{{{workspace}}}}; locale {{{{locale}}}}."
            ),
            interpolate: true,
        });
    }
    for index in 0..contexts {
        assembler.contexts.push(ContextBlock {
            name: format!("context-{index}"),
            order: index as i64,
            text: format!(
                "Context {index} references {{{{workspace}}}} and stays deterministic."
            ),
            interpolate: true,
        });
    }
    for index in 0..variables {
        assembler
            .variables
            .insert(format!("var{index}"), format!("value-{index}"));
    }
    assembler
        .variables
        .insert("workspace".to_string(), "/workspace".to_string());
    assembler
        .variables
        .insert("locale".to_string(), "en".to_string());
    for index in 0..tools {
        assembler.tools.push(ToolSchema {
            name: format!("tool_{index}"),
            description: format!("Benchmark tool {index}"),
            parameters: json!({
                "type": "object",
                "properties": {
                    "query": { "type": "string", "description": "query text" },
                    "limit": { "type": "integer", "minimum": 1 }
                },
                "required": ["query"]
            }),
        });
    }
    assembler
}

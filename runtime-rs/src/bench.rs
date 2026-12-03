//! Benchmark statistics and process-memory sampling.

use serde::Serialize;
use std::time::Instant;

#[derive(Clone, Debug, Serialize)]
pub struct Stats {
    pub workload: String,
    pub runtime: String,
    pub iterations: u64,
    pub warmup: u64,
    pub operations: u64,
    pub total_ms: f64,
    pub ops_per_sec: f64,
    pub mean_ms: f64,
    pub p50_ms: f64,
    pub p95_ms: f64,
    pub p99_ms: f64,
    pub min_ms: f64,
    pub max_ms: f64,
    pub rss_kb: u64,
    pub config: serde_json::Value,
}

/// Convert microseconds to milliseconds with three decimals.
fn ms(value: u128) -> f64 {
    (value as f64) / 1000.0
}

/// Build a stats record from per-operation durations. Each element is one
/// operation's wall time in microseconds; a "batch" of multiple appends is one
/// operation.
pub fn summarize(
    workload: &str,
    iterations: u64,
    warmup: u64,
    mut samples_us: Vec<u128>,
    rss_kb: u64,
    config: serde_json::Value,
) -> Stats {
    samples_us.sort_unstable();
    let total_us: u128 = samples_us.iter().sum();
    let n = samples_us.len().max(1) as u128;
    let percentile = |pct: f64| -> f64 {
        if samples_us.is_empty() {
            return 0.0;
        }
        let rank = ((pct / 100.0) * (samples_us.len() as f64 - 1.0)).round() as usize;
        ms(samples_us[rank])
    };
    let total_s = (total_us as f64) / 1_000_000.0;
    Stats {
        workload: workload.to_string(),
        runtime: "rust".to_string(),
        iterations,
        warmup,
        operations: iterations,
        total_ms: (total_us as f64 / 1000.0 * 1000.0).round() / 1000.0,
        ops_per_sec: if total_s > 0.0 {
            (iterations as f64 / total_s * 1000.0).round() / 1000.0
        } else {
            0.0
        },
        mean_ms: ms(total_us / n),
        p50_ms: percentile(50.0),
        p95_ms: percentile(95.0),
        p99_ms: percentile(99.0),
        min_ms: samples_us.first().map(|value| ms(*value)).unwrap_or(0.0),
        max_ms: samples_us.last().map(|value| ms(*value)).unwrap_or(0.0),
        rss_kb,
        config,
    }
}

/// Run `warmup` untimed calls then `iterations` timed calls.
pub fn measure<F, E>(warmup: u64, iterations: u64, mut op: F) -> Result<(Vec<u128>, u128), E>
where
    F: FnMut(u64) -> Result<(), E>,
{
    for index in 0..warmup {
        op(index)?;
    }
    let mut samples = Vec::with_capacity(iterations as usize);
    let overall = Instant::now();
    for index in 0..iterations {
        let start = Instant::now();
        op(index)?;
        samples.push(start.elapsed().as_micros());
    }
    Ok((samples, overall.elapsed().as_micros()))
}

/// Peak resident set size in KiB on Linux, best effort on other platforms.
pub fn peak_rss_kb() -> u64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(status) = std::fs::read_to_string("/proc/self/status") {
            for line in status.lines() {
                if let Some(rest) = line.strip_prefix("VmHWM:") {
                    if let Some(value) = rest.split_whitespace().next() {
                        if let Ok(kb) = value.parse::<u64>() {
                            return kb;
                        }
                    }
                }
            }
        }
    }
    0
}

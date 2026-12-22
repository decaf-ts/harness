const http = require('http');
http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
    let body = {}; try { body = JSON.parse(b); } catch {}
    const msgs = body.messages || [];
    const text = (m) => typeof m?.content === 'string' ? m.content : (m?.content || []).map((p) => p.text || '').join('');
    const users = msgs.filter((m) => m.role === 'user').map(text).filter((t) => !t.startsWith('<'));
    const last = users[users.length - 1] || '';
    const afterTool = msgs[msgs.length - 1]?.role === 'tool' || msgs.slice(msgs.map((m) => m.role).lastIndexOf('user') + 1).some((m) => m.role === 'tool');
    if (last.includes('fail')) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'stub failure' } })); }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const chunk = (delta, finish = null) => res.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'stub', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    const end = () => { res.write('data: [DONE]\n\n'); res.end(); };
    if (last.includes('tool') && !afterTool) {
      chunk({ role: 'assistant', content: 'calling ' });
      chunk({ tool_calls: [{ index: 0, id: 'call_' + Date.now(), type: 'function', function: { name: 'nope_tool', arguments: '{}' } }] });
      chunk({}, 'tool_calls'); return end();
    }
    if (last.includes('slow')) {
      let n = 0; const t = setInterval(() => { chunk({ content: 'word ' }); if (++n > 40) { clearInterval(t); chunk({}, 'stop'); end(); } }, 250);
      return res.on('close', () => clearInterval(t));
    }
    chunk({ role: 'assistant', content: 'Reply: ' + last }); chunk({}, 'stop'); end();
  });
}).listen(3962);

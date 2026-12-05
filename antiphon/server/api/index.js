/**
 * Vercel serverless entry — picks app by SERVICE_TYPE env.
 * rachax402-storage:       SERVICE_TYPE=storage        (default)
 * rachax402-analyzer:      SERVICE_TYPE=analyzer
 * rachax402-market-signal: SERVICE_TYPE=market-signal
 */
const service = ['analyzer', 'market-signal'].includes(process.env.SERVICE_TYPE)
  ? process.env.SERVICE_TYPE
  : 'storage';

const mod = service === 'analyzer'
  ? await import('../agentB-server.js')
  : service === 'market-signal'
    ? await import('../market-signal-server.js')
    : await import('../pinata-server.js');

export default mod.default;

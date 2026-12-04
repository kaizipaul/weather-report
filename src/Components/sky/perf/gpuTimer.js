// How long each pass of the sky takes on the GPU, from timer queries
// (EXT_disjoint_timer_query_webgl2: desktop Chrome, Edge and Firefox;
// not Safari or most phones, where it returns null). Results come back a
// frame or two late; each pass keeps a smoothed average in milliseconds.
// One query runs at a time, so passes are timed one after another.
export default function createGpuTimer(gl) {
  const ext = gl?.getExtension?.('EXT_disjoint_timer_query_webgl2');
  if (!ext) return null;
  const pending = [];
  const free = [];
  const avg = {};
  let open = null;

  const poll = () => {
    // a disjoint event (power state, another context) spoils what is in flight
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (pending.length) {
      const { name, query } = pending[0];
      if (!disjoint && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      pending.shift();
      if (!disjoint) {
        const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        avg[name] = avg[name] === undefined ? ms : avg[name] * 0.9 + ms * 0.1;
      }
      free.push(query);
    }
  };

  return {
    begin(name) {
      if (open) this.end();
      const query = free.pop() || gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      open = { name, query };
    },
    end() {
      if (!open) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(open);
      open = null;
      // (don't pile up queries a stalled GPU never answers)
      if (pending.length > 64) free.push(pending.shift().query);
    },
    // { pass: ms }, averaged
    read() {
      poll();
      return { ...avg };
    },
    dispose() {
      [...pending.map((p) => p.query), ...free].forEach((q) => gl.deleteQuery(q));
      pending.length = 0;
      free.length = 0;
    },
  };
}

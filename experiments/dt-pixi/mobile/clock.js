(()=>{
let fakeNow = 1000;
    const epoch = Date.UTC(2026, 0, 1);
    // DT-638: 重さを測るための本物の時計（ゲームには渡さない。dt-run-stats --perf・dt-perf-replay が使う）
    const realNow = performance.now.bind(performance);
    window.__dtRealNow = () => realNow();
    performance.now = () => fakeNow;
    Date.now = () => epoch + fakeNow;
    // タイマーも全部この時計に載せる。本物の setTimeout / requestAnimationFrame が残っていると、
    // 実行の速さ次第で発火する歩がずれ（ステージクリア後の演出など）、同じシードでも結果が揺れる
    let timerSeq = 1;
    const timers = new Map();   // id -> { at, fn, args, every }
    const addTimer = (fn, ms, args, every) => {
      const id = timerSeq++;
      timers.set(id, { at: fakeNow + Math.max(0, Number(ms) || 0), fn, args, every, seq: id });
      return id;
    };
    window.__dtTicks = [];
    window.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, args, 0);
    window.clearTimeout = (id) => { timers.delete(id); };
    window.setInterval = (fn, ms, ...args) => {
      // ゲームループ（16ms 以上の間隔）は捕まえて、歩ごとに自分で呼ぶ
      if (ms >= 16 && window.__dtTicks.length === 0) { window.__dtTicks.push(fn); return 0; }
      return addTimer(fn, ms, args, Math.max(1, Number(ms) || 1));
    };
    window.clearInterval = (id) => { timers.delete(id); };
    let rafQueue = [];
    window.requestAnimationFrame = (fn) => { const id = timerSeq++; rafQueue.push({ id, fn }); return id; };
    window.cancelAnimationFrame = (id) => { rafQueue = rafQueue.filter(r => r.id !== id); };
    const runDue = () => {
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= fakeNow && (!next || t.at < next[1].at || (t.at === next[1].at && t.seq < next[1].seq))) next = [id, t];
        if (!next) break;
        const [id, t] = next;
        if (t.every) { t.at += t.every; t.seq = timerSeq++; } else timers.delete(id);
        if (typeof t.fn === "function") t.fn(...t.args);
      }
    };
    window.__dtStep = (ms) => {
      fakeNow += ms;
      runDue();
      for (const fn of window.__dtTicks) fn();
      const frame = rafQueue; rafQueue = [];
      for (const r of frame) r.fn(fakeNow);
    };
    // DT-615: 1回の呼びかけで n 歩進める（ページへの往復を減らす）。stop が真を返したらそこで止まり、進めた歩数を返す
    window.__dtStepMany = (ms, n, stop) => {
      for (let k = 1; k <= n; k++) { window.__dtStep(ms); if (stop && stop()) return k; }
      return n;
    };
})();

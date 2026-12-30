/* Реклама за награду. Сейчас — заглушка: экран с отсчётом, крестик раньше срока закрывает без награды.
   Настоящий SDK подключается здесь же: createAds возвращает { rewarded(место) → Promise<true, если досмотрел> }, больше игра о рекламе ничего не знает. */
export const AD_SEC = 3;
export function createAds(root, icon = '') {
  const el = document.createElement('div'); el.className = 'scr ad'; root.append(el);
  return { rewarded: () => new Promise(done => {
    el.innerHTML = `<div class="show">${icon}<b>Здесь будет реклама</b></div><button class="round x" data-a="" aria-label="Закрыть без награды"><svg class="cnt" viewBox="-50 -50 100 100"><circle r="45"/><circle class="v" r="45" pathLength="1" transform="rotate(-90)"/></svg><span></span></button>`;
    const num = el.querySelector('span'), arc = el.querySelector('.v'), t0 = performance.now(); let raf = 0; const end = ok => { cancelAnimationFrame(raf); el.innerHTML = ''; done(ok); };
    const tick = () => { const t = (performance.now() - t0) / 1000; num.textContent = Math.max(1, Math.ceil(AD_SEC - t)); arc.style.strokeDasharray = `${Math.min(1, t / AD_SEC)} 2`; if (t >= AD_SEC) end(true); else raf = requestAnimationFrame(tick); };
    el.querySelector('button').onclick = () => end(false); tick();
  }) };
}

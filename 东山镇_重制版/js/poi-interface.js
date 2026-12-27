/* On-demand navigation and source notes for the eight added places. */
(function () {
  'use strict';
  const data = window.DSPOIExpansion;
  const menu = document.getElementById('poiMenu');
  const dialog = document.getElementById('poiEvidence');
  const menuPlaces = document.getElementById('poiMenuPlaces');
  const evidencePlaces = document.getElementById('poiEvidencePlaces');
  if (!data || !Array.isArray(data.pois) || !menu || !dialog || !menuPlaces || !evidencePlaces) return;
  const archive = '../东山镇_资料储备/2026-10-23_待建场所/index.html';
  const summary = menu.querySelector('summary');
  const statusFallback = {
    'moli-middle-school':'源地块',
    'moli-primary-school':'源地块',
    'dongshan-bus-terminal':'源地块',
    'fahai-temple':'示意 · 位置待核',
    'moli-viewing-pavilion':'示意 · 身份待核',
    'huihetang':'相对示意',
    'zishi-street':'相对示意',
    'hanshan-port':'相对示意'
  };
  const navigationButtons = [];
  const make = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = String(content);
    return node;
  };
  const labelFor = p => p.placementLabel || p.statusLabel || statusFallback[p.id] || '资料综合';
  function go(p, fromDialog) {
    const map = window.DSRemake;
    if (!map || typeof map.goToPlace !== 'function') return;
    if (fromDialog) dialog.close();
    menu.open = false;
    map.goToPlace(p.id);
    summary.focus({preventScroll:true});
  }
  function link(url, title) {
    const node = make('a', '', title + ' ↗');
    node.href = url;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    return node;
  }
  for (const p of data.pois) {
    const button = make('button', 'poi-menu-place');
    button.type = 'button';
    button.dataset.poiId = p.id;
    button.title = p.name + ' · ' + labelFor(p);
    const menuName = p.id === 'moli-primary-school' ? '莫厘实验小学' : p.name;
    button.append(make('span', 'poi-menu-name', menuName), make('small', 'poi-placement', statusFallback[p.id] || labelFor(p)));
    button.addEventListener('click', () => go(p, false));
    menuPlaces.append(button);
    navigationButtons.push(button);

    const item = make('li', 'poi-evidence-place');
    item.id = 'poi-evidence-' + p.id;
    const heading = make('div', 'poi-evidence-heading');
    heading.append(make('h3', '', p.name), make('span', 'poi-placement', labelFor(p)));
    item.append(heading);
    if (p.description) item.append(make('p', 'poi-description', p.description));
    const notes = make('dl', 'poi-evidence-notes');
    notes.append(make('dt', '', '位置'), make('dd', '', p.locationNote || '按资料中的相对位置综合，具体建筑锚点待核。'));
    notes.append(make('dt', '', '尺度'), make('dd', '', p.scaleNote || '与现有构件共用模型米；建筑轮廓、层高与细部按参考资料综合。'));
    item.append(notes);
    const actions = make('div', 'poi-evidence-actions');
    const visit = make('button', 'poi-visit', '前往场景');
    visit.type = 'button';
    visit.dataset.poiId = p.id;
    visit.setAttribute('aria-label', '前往' + p.name);
    visit.addEventListener('click', () => go(p, true));
    navigationButtons.push(visit);
    actions.append(visit, link(p.archiveUrl || archive + '#' + encodeURIComponent(p.id), '资料与参考图'));
    if (p.sourceUrl) actions.append(link(p.sourceUrl, '原始来源'));
    item.append(actions);
    evidencePlaces.append(item);
  }
  function updateState(event) {
    for(const p of data.pois){const item=document.getElementById('poi-evidence-'+p.id),dd=item&&item.querySelectorAll('dd');if(dd&&dd.length>1){dd[0].textContent=p.locationNote||'';dd[1].textContent=p.scaleNote||'';}}
    const map = window.DSRemake;
    const active = event && event.detail && event.detail.id || map && map.currentPlace;
    navigationButtons.forEach(button => {
      button.disabled = !(map && map.ready && typeof map.goToPlace === 'function');
      button.classList.toggle('active', button.dataset.poiId === active);
      if (button.classList.contains('poi-menu-place')) {
        if (button.dataset.poiId === active) button.setAttribute('aria-current', 'location');
        else button.removeAttribute('aria-current');
      }
    });
  }
  function closeMenu(returnFocus) {
    if (!menu.open) return;
    menu.open = false;
    if (returnFocus) summary.focus({preventScroll:true});
  }
  menu.addEventListener('toggle', () => summary.setAttribute('aria-expanded', String(menu.open)));
  menu.addEventListener('keydown', event => {
    // Keep native summary/button keyboard behavior, without moving the map below it.
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); closeMenu(true); }
  });
  document.addEventListener('pointerdown', event => { if (!menu.contains(event.target)) closeMenu(false); });
  document.addEventListener('focusin', event => { if (!menu.contains(event.target)) closeMenu(false); });
  document.getElementById('poiEvidenceToggle').addEventListener('click', () => {
    closeMenu(false);
    if (!dialog.open) dialog.showModal();
  });
  document.getElementById('closePoiEvidence').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => summary.focus({preventScroll:true}));
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  window.addEventListener('ds:ready', updateState);
  window.addEventListener('ds:placechange', updateState);
  updateState();
}());

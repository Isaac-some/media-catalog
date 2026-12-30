'use strict';
function init() {
  $('#mag').innerHTML = ic('Search', 18);
  $('#clearQ').innerHTML = ic('X', 16);
  $('.hamburger').innerHTML = ic('Menu');
  $('#help').innerHTML =
    ic('CircleHelp', 17) + (localCatalog ? '<span>数据说明</span>' : '<span>演示说明</span>');
  initLocalClips();
  initBar();
  modal.oncancel = (e) => {
    e.preventDefault();
    if (modal.classList.contains('vbPanel')) return vbDismiss();
    if (modal.classList.contains('fldPanel')) return fieldAction('fldCancel');
    closePanel();
  };
  document.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      showPopup(false);
      document.body.classList.remove('menu');
    }
    if (e.key === '/' && !modal.open && document.activeElement !== input) {
      e.preventDefault();
      input.focus();
    }
    if (
      !e.target.closest('video') &&
      modal.open &&
      modal.classList.contains('viewer') &&
      ['ArrowLeft', 'ArrowRight'].includes(e.key)
    )
      $(e.key === 'ArrowLeft' ? '.back' : '.next')?.click();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#searchForm')) showPopup(false);
    if (e.target === modal) {
      let r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
        if (modal.classList.contains('vbPanel')) return vbDismiss();
        closePanel();
      }
      return;
    }
    let el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    let [a, p] = el.dataset.act.split(':'),
      n = nodes[p] || null,
      x = records[p];
    if (['epWhole', 'epApply', 'epScope', 'epRelax', 'epMeta'].includes(a)) return episodeCommand(a, p);
    if (a === 'verBatch') return vbOpen(n || st.node);
    if (a === 'verGap') return verGap(n);
    if (a === 'verComplete') return verToggle('complete');
    if (a === 'verSame') return verToggle('sameEpisode');
    if (a === 'vbTray') return vbOpen(null, true);
    if (a === 'vbCancel' || a === 'vbApply') return vbDismiss(a === 'vbApply');
    if (a.startsWith('fld')) return fieldAction(a, p);
    if (a.startsWith('sel') || ['expCsv', 'expJson', 'expClear'].includes(a)) return selectionAction(a, p);
    switch (a) {
      case 'stockView':
        save();
        st.inventory = true;
        st.mode = 'A';
        st.limit = 36;
        return render();
      case 'inventory':
        save();
        st.inventory = !st.inventory;
        st.limit = 36;
        return render();
      case 'path':
        if (modal.open) closePanel();
        return go(n);
      case 'z':
        if (modal.open) closePanel();
        return search('', 'z:' + p);
      case 'zp':
        return changePair(p);
      case 'filmBack':
        return filmography(filmScroll);

      case 'filmography':
        return filmography();
      case 'filmCsv':
        return filmCsv();
      case 'castPicker':
        return castPicker();
      case 'choose': {
        let t = suggestions[p];
        if (t) return search(t.title, t.action);
        return;
      }
      case 'localClips':
        return manageLocalClips();
      case 'localPick':
        return pickClipDirectory();
      case 'localFallback':
        return $('#clipDirectory')?.click();
      case 'localDetach':
        updateClipEntries(new Map());
        return manageLocalClips();
      case 'localPlay':
        return playLocalClip(n);
      case 'online':
        return openOnline(n, el.dataset.onlineKey);
      case 'shelf':
        if (el.getAttribute('aria-pressed') === 'true') return;
        return openShelf(p);
      case 'home':
      case 'clearQ':
        return search('', 'blank');
      case 'direct':
      case 'go':
        return go(n, a === 'direct');
      case 'jump':
        if (modal.open) closePanel();
        return go(n, false, true);
      case 'quick': {
        let [key, k] = p.split(',');
        save();
        if (st.type !== k) st.type = '全部';
        Object.assign(st, { raw: null, node: nodes[key], mode: 'B', tab: k, limit: 36 });
        st.expanded.add(key);
        return render();
      }
      case 'expand':
        st.expanded.has(p) ? st.expanded.delete(p) : st.expanded.add(p);
        tree();
        return pickStatus();
      case 'collapse':
        st.expanded.clear();
        tree();
        return pickStatus();
      case 'side':
        document.body.classList.toggle(matchMedia('(max-width: 940px)').matches ? 'menu' : 'hiddenSide');
        return;
      case 'wide':
      case 'trailer':
      case 'example':
        if (modal.open) closePanel();
        return search('', a);
      case 'multi':
        closePanel();
        return search('B0102', 'file:B0102');
      case 'actor': {
        let t = fullCast.find((a) => a.id == p);
        closePanel();
        return search(t.name);
      }
      case 'kind':
        return selectKind(p);
      case 'videoHub':
        return search('MP4');

      case 'vvSwitch':
        return vvSwitch(x);
      case 'vvOpen':
      case 'watch':
        return watch(x);
      case 'clipPrev':
        return clipStep(-1);
      case 'clipNext':
        return clipStep(1);
      case 'mode':
        save();
        st.mode = p;
        break;
      case 'directKind':
        save();
        st.raw = null;
        st.direct = true;
        st.tab = p;
        st.mode = 'B';
        break;
      case 'prev': {
        let old = st.history.pop();
        Object.assign(st, old);
        return render(old.scroll);
      }
      case 'addTerm':
        return addTerm();
      case 'termMore':
        return showMoreTerms?.();
      case 'termChoice':
        return chooseTerm(+p);
      case 'removeTerm':
        return removeTerm(+p);
      case 'remove': {
        save();
        st.raw = null;
        st[p] = clean()[p];
        if (p === 'q') {
          Object.assign(st, {
            query: '',
            zGroup: '',
            zCo: '',
            baseQuery: null,
            actorNames: [],
            subjects: [],
            parseError: '',
            inventory: false,
          });
        }
        st.tab = '全部';
        break;
      }
      case 'clear':
        save();
        Object.assign(st, clean());
        break;
      case 'reset':
        $('#width').value = $('#height').value = '';
        for (let k of ['type', 'year', 'op', 'hOp', 'sort', 'fmt']) $('#' + k).selectedIndex = 0;
        return;
      case 'w':
        $('#width').value = p;
        return;
      case 'filter':
        return filters();
      case 'detail':
        return details(n);
      case 'credits':
        return details(n, true);
      case 'view':
        return zoom(x);
      case 'back':
      case 'next': {
        let item = selectedList[selectedList.indexOf(activeItem) + (a === 'next' ? 1 : -1)];
        if (item) zoom(item, true);
        return;
      }
      case 'pick':
        return togglePick(el);
      case 'close':
        return closePanel();
      case 'help':
        return help();
      case 'tray':
        return tray();
      case 'export':
        return resultExport();
      case 'more':
        st.limit += 36;
        return render(main.scrollTop);
      default:
        return;
    }
    st.limit = 36;
    render();
  });
  render();
}

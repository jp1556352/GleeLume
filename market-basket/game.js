  const itemNames = [
    'Apples', 'Bread', 'Cheddar', 'Milk',
    'Carrots', 'Eggs', 'Tomatoes', 'Strawberries',
    'Potatoes', 'Cucumber', 'Lemons', 'Oranges',
    'Honey', 'Tea', 'Tulips', 'Pears'
  ];

  const rounds = [
    { title: 'A picnic in the park', list: [0, 1, 2], extras: [6, 14, 11] },
    { title: 'From the veg stall', list: [4, 8, 9], extras: [3, 5, 7] },
    { title: 'Afternoon tea', list: [13, 7, 12], extras: [6, 10, 8] },
    { title: 'A fruit bowl', list: [15, 11, 0], extras: [9, 4, 14] },
    { title: 'Breakfast at home', list: [5, 3, 1], extras: [8, 7, 12] },
    { title: 'A thank-you basket', list: [14, 12, 13], extras: [4, 2, 15] }
  ];

  const byId = (id) => document.getElementById(id);
  const game = byId('game');
  const summary = byId('summary');
  const list = byId('shopping-items');
  const stall = byId('stall');
  const advance = byId('advance');
  const feedback = byId('feedback');
  const fullscreen = byId('fullscreen');
  let roundIndex = 0;
  let roundResults = [];
  let collected = new Set();

  function shuffle(items) {
    for (let index = items.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [items[index], items[other]] = [items[other], items[index]];
    }
    return items;
  }

  function feedbackMessage(message, tone = '') {
    feedback.dataset.tone = tone;
    feedback.textContent = message;
  }

  function renderBasket(round) {
    list.replaceChildren();
    byId('basket-fill').replaceChildren();
    for (const item of round.list) {
      const picked = collected.has(item);
      const entry = document.createElement('li');
      entry.classList.toggle('found', picked);
      const mark = document.createElement('span');
      mark.className = 'list-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = picked ? '✓' : '';
      entry.append(mark, itemNames[item]);

      if (picked) {
        const status = document.createElement('span');
        status.className = 'sr-only';
        status.textContent = ' (collected)';
        entry.append(status);
      }
      list.append(entry);
    }

    byId('basket-label').textContent = collected.size + ' of ' + round.list.length + ' in the basket';
    for (let index = 0; index < round.list.length; index++) {
      const dot = document.createElement('span');
      dot.className = index < collected.size ? 'step-dot filled' : 'step-dot';
      dot.textContent = index < collected.size ? '✓' : '';
      byId('basket-fill').append(dot);
    }
  }

  function makeTile(item) {
    const button = document.createElement('button');
    button.className = 'tile';
    button.type = 'button';
    button.dataset.item = item;
    const photo = document.createElement('span');
    photo.className = 'picture';
    photo.setAttribute('aria-hidden', 'true');
    photo.style.setProperty('--tile-x', (item % 4) * 100 / 3 + '%');
    photo.style.setProperty('--tile-y', Math.floor(item / 4) * 100 / 3 + '%');
    const name = document.createElement('span');
    name.className = 'item-name';
    name.textContent = itemNames[item];
    button.append(photo, name);
    return button;
  }

  function renderRound(moveFocus = false) {
    const round = rounds[roundIndex];
    collected = new Set();
    summary.hidden = true;
    game.hidden = false;
    byId('round-meter').hidden = false;
    byId('round-title').textContent = round.title;
    byId('round-count').textContent = 'Round ' + (roundIndex + 1) + ' of ' + rounds.length;
    const steps = rounds.map((_, index) => {
      const step = document.createElement('span');
      step.classList.toggle('reached', index < roundIndex);
      step.classList.toggle('current', index === roundIndex);
      return step;
    });
    byId('round-track').replaceChildren(...steps);
    renderBasket(round);
    const displayed = shuffle([...round.list, ...round.extras]);
    stall.replaceChildren(...displayed.map(makeTile));
    advance.textContent = roundIndex === rounds.length - 1 ? 'Skip final round' : 'Skip round';
    advance.classList.remove('primary');
    feedbackMessage('Tell the host which item to pick.');
    if (moveFocus) byId('round-title').focus();
  }

  function pickItem(button) {
    const round = rounds[roundIndex];
    const item = Number(button.dataset.item);
    if (collected.has(item) || collected.size === round.list.length) return;
    stall.querySelector('.wrong')?.classList.remove('wrong');

    if (!round.list.includes(item)) {
      button.classList.add('wrong');
      feedbackMessage(itemNames[item] + ' can stay on the stall. Try another item.', 'try');
      return;
    }

    collected.add(item);
    const pickedMark = document.createElement('span');
    pickedMark.className = 'picked-mark';
    pickedMark.setAttribute('aria-hidden', 'true');
    pickedMark.textContent = '✓';
    button.append(pickedMark);
    button.setAttribute('aria-label', itemNames[item] + ', in the basket');
    button.setAttribute('aria-disabled', 'true');
    renderBasket(round);

    if (collected.size === round.list.length) {
      for (const tile of stall.querySelectorAll('button')) {
        tile.setAttribute('aria-disabled', 'true');
      }
      advance.textContent = roundIndex === rounds.length - 1 ? 'Finish game' : 'Next round';
      advance.classList.add('primary');
      feedbackMessage('Basket full! You found everything on the list.');
      return;
    }
    feedbackMessage(itemNames[item] + ' added to the basket.');
  }

  function showSummary() {
    game.hidden = true;
    byId('round-meter').hidden = true;
    summary.hidden = false;
    const full = roundResults.filter((result) => result.full).length;
    const items = roundResults.reduce((total, result) => total + result.count, 0);
    byId('summary-result').textContent = 'You filled ' + full + ' of ' + rounds.length +
      ' baskets and collected ' + items + ' ' + (items === 1 ? 'item.' : 'items.');
    byId('summary-title').focus();
  }

  stall.addEventListener('click', (event) => {
    const tile = event.target.closest('button[data-item]');
    if (tile) pickItem(tile);
  });

  advance.addEventListener('click', () => {
    roundResults.push({ count: collected.size, full: collected.size === rounds[roundIndex].list.length });
    if (roundIndex === rounds.length - 1) {
      showSummary();
      return;
    }
    roundIndex++;
    renderRound(true);
  });

  byId('replay').addEventListener('click', () => {
    roundIndex = 0;
    roundResults = [];
    renderRound(true);
  });

  fullscreen.hidden = !document.fullscreenEnabled;
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      byId('screen-message').textContent = 'Full screen is unavailable here. You can use your browser’s full screen control.';
    }
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  });

  renderRound();

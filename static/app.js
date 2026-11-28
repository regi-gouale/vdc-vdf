function calendarAge(birthDay, ceremonyDay) {
  if (!birthDay || !ceremonyDay || birthDay > ceremonyDay) return null;
  const [year, month, day] = ceremonyDay.split('-').map(Number);
  const [birthYear, birthMonth, birthDate] = birthDay.split('-').map(Number);
  const anniversary = Math.min(birthDate, new Date(Date.UTC(year, month, 0)).getUTCDate());
  return (year - birthYear) * 12 + month - birthMonth - Number(day < anniversary);
}

const application = document.querySelector('[data-application]');
const children = document.querySelector('#child-fields');
if (application && children) {
  const eventSelect = application.elements.event;
  const addChild = document.querySelector('#add-child');
  const template = children.firstElementChild.cloneNode(true);
  for (const input of template.querySelectorAll('input')) input.value = '';
  const updateAge = () => {
    const event = eventSelect.selectedOptions[0]?.dataset.day;
    for (const row of children.children) {
      const months = calendarAge(row.querySelector('[name="birth"]').value, event);
      const output = row.querySelector('output');
      output.textContent = months === null ? '' : months >= 24 ?
        `${Math.floor(months / 12)} ans le jour de la cérémonie · À vérifier` :
        `${months} mois le jour de la cérémonie`;
      output.classList.toggle('attention', months !== null && months >= 24);
    }
  };
  application.addEventListener('change', updateAge);
  addChild.addEventListener('click', () => {
    if (children.childElementCount >= 8) return;
    const row = template.cloneNode(true);
    const remove = row.querySelector('.remove-child');
    remove.hidden = false;
    children.append(row);
    row.querySelector('input').focus();
    addChild.disabled = children.childElementCount >= 8;
  });
  children.addEventListener('click', event => {
    if (!event.target.closest('.remove-child')) return;
    event.target.closest('.child-entry').remove();
    addChild.disabled = false;
    addChild.focus();
  });
  addChild.disabled = children.childElementCount >= 8;
  updateAge();
}

const decision = document.querySelector('[data-decision]');
if (decision) {
  const updateDecision = () => {
    const value = decision.elements.decision.value;
    decision.querySelector('[data-decision-day]').hidden = value === 'waiting';
    decision.elements.day.required = value !== 'waiting';
    decision.querySelector('[data-followup]').hidden = value !== 'more';
    decision.elements.followup.required = value === 'more';
    decision.querySelector('[data-approval]').hidden = value !== 'approved';
  };
  decision.addEventListener('change', updateDecision);
  updateDecision();
}

const birthday = document.querySelector('[data-birthday]');
if (birthday) {
  const preview = birthday.querySelector('.share-preview');
  const updateBirthday = () => {
    const {day, month, share} = birthday.elements;
    preview.hidden = !share.checked || !day.value || !month.value;
    preview.querySelector('[data-value]').textContent = preview.hidden ? '' :
      `${preview.dataset.person} · ${day.value} ${month.selectedOptions[0].textContent.toLowerCase()}`;
  };
  birthday.addEventListener('change', updateBirthday);
  updateBirthday();
}
document.querySelector('[data-print]')?.addEventListener('click', () => window.print());

const drawer = document.querySelector('.drawer');
if (drawer) {
  document.querySelector('#main').inert = true;
  document.querySelector('.sidebar').inert = true;
  const close = drawer.querySelector('.drawer-top a');
  drawer.querySelector('#drawer-title').focus();
  drawer.addEventListener('keydown', event => {
    if (event.key === 'Escape') location.assign(close.href);
    if (event.key !== 'Tab') return;
    const controls = [...drawer.querySelectorAll('a[href], input, select, textarea, button')]
      .filter(element => !element.disabled && element.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    const atHeading = document.activeElement.id === 'drawer-title';
    if (event.shiftKey && (atHeading || document.activeElement === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

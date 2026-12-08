(() => {
  const view = document.body.dataset.view;
  const content = document.querySelector("#content");
  const people = ["Alex", "Mira", "Sam"];
  const places = [
    { name: "Küche", icon: "◒", tone: "amber" },
    { name: "Bad", icon: "≈", tone: "blue" },
    { name: "Wohnzimmer", icon: "⌂", tone: "rose" },
    { name: "Flur & Sonstiges", icon: "◇", tone: "green" },
  ];
  const initial = [
    { id: 1, title: "Bad putzen", room: 1, due: -1, minutes: 25, effort: 3, urgent: true, important: true, owner: "", done: false },
    { id: 2, title: "Biomüll rausbringen", room: 0, due: 0, minutes: 10, effort: 1, urgent: true, important: false, owner: "Alex", done: false },
    { id: 3, title: "Kühlschrank auswischen", room: 0, due: 1, minutes: 35, effort: 3, urgent: false, important: true, owner: "Sam", done: false },
    { id: 4, title: "Pflanzen gießen", room: 2, due: 0, minutes: 10, effort: 1, urgent: false, important: false, owner: "", done: false },
    { id: 5, title: "Sofa absaugen", room: 2, due: 4, minutes: 20, effort: 2, urgent: false, important: false, owner: "", done: false },
    { id: 6, title: "Flur aufräumen", room: 3, due: null, minutes: 30, effort: 2, urgent: false, important: false, owner: "Mira", done: false },
    { id: 7, title: "Handtücher wechseln", room: 1, due: null, minutes: 15, effort: 1, urgent: false, important: false, owner: "", done: false },
    { id: 8, title: "Wasserkocher entkalken", room: 0, due: 6, minutes: 15, effort: 1, urgent: false, important: false, owner: "Alex", done: false },
    { id: 9, title: "Briefkasten leeren", room: 3, due: -1, minutes: 5, effort: 1, urgent: false, important: false, owner: "Sam", done: true },
    { id: 10, title: "Spiegel reinigen", room: 1, due: 0, minutes: 15, effort: 2, urgent: false, important: false, owner: "Mira", done: true },
  ];
  let tasks = structuredClone(initial);
  let filter = "all";
  let activeRoom = null;
  let current = null;
  let sort = { key: "priority", reverse: true };
  let lastTrigger;
  const today = new Date();
  const escape = value => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  function dateAt(offset) {
    const date = new Date(today);
    date.setDate(date.getDate() + offset);
    return date;
  }
  const format = (date, options) => new Intl.DateTimeFormat("de-AT", options).format(date);
  const shortDate = due => due === null ? "Ohne Termin" : format(dateAt(due), { day: "numeric", month: "short" });
  const dueLabel = due => due === 0 ? "Heute" : due === 1 ? "Morgen" : shortDate(due);
  const ownerLabel = task => task.owner || "Nicht zugewiesen";
  const points = task => Math.ceil(task.minutes / 15) * task.effort;
  function priority(task) {
    const deadline = task.due === null ? 0 : task.due < 0 ? 50 :
      task.due === 0 ? 40 : task.due === 1 ? 30 : task.due <= 7 ? 15 : 0;
    return deadline + 30 * task.important + 20 * task.urgent + 5 * (task.minutes <= 30);
  }
  function reasons(task) {
    return [
      task.due === null ? "Keine Fälligkeit" : task.due < 0 ? "Überfällig" :
        task.due === 0 ? "Heute fällig" : task.due === 1 ? "Morgen fällig" :
          task.due <= 7 ? "Innerhalb von sieben Tagen fällig" : "",
      task.important ? "Wichtig" : "", task.urgent ? "Dringend" : "",
      task.minutes <= 30 ? "Bis 30 Minuten Aufwand" : "",
    ].filter(Boolean);
  }
  function ranked(items) {
    return [...items].sort((a, b) => priority(b) - priority(a) ||
      (a.due ?? Infinity) - (b.due ?? Infinity) || a.id - b.id);
  }
  const button = (label, action, id, classes = "subtle") =>
    `<button class="${classes}" data-action="${action}"${id == null ? "" : ` data-id="${id}"`}>${escape(label)}</button>`;
  const name = (task, action = "details") => button(task.title, action, task.id, "task-name plain");
  const empty = message => `<p class="empty">${escape(message)}</p>`;
  const actionFor = task => task.done ? button("Wieder öffnen", "toggle", task.id) :
    task.owner ? button("Erledigen", "toggle", task.id) : button("Übernehmen", "claim", task.id);

  function agenda() {
    const open = ranked(tasks.filter(task => !task.done && (filter !== "mine" || task.owner === "Alex")));
    const sections = filter === "done" ? [["Erledigt", "", ranked(tasks.filter(task => task.done))]] : [
      ["Überfällig", "late", open.filter(task => task.due !== null && task.due < 0)],
      ["Heute", "today", open.filter(task => task.due === 0)],
      ["Demnächst", "upcoming", open.filter(task => task.due > 0)],
      ["Ohne Termin", "undated", open.filter(task => task.due === null)],
    ];
    return sections.filter(([, , items]) => items.length).map(([label, tone, items]) =>
      `<section class="timeline-group ${tone}">
        <h2>${label} <small>${items.length}</small></h2>
        <ul class="timeline">${items.map(task => `<li>
          <div class="timeline-date">${task.due === null ? "–" : shortDate(task.due)}</div>
          <div>${name(task)}<p>${escape(ownerLabel(task))} · ${task.minutes} Min.</p></div>
          <div class="timeline-action">${button(task.done ? "Wieder öffnen" : "Erledigen", "toggle", task.id)}</div>
        </li>`).join("")}</ul>
      </section>`).join("") || empty("Keine Aufgaben in dieser Ansicht.");
  }

  function board() {
    const groups = [
      ["Frei", "free", tasks.filter(task => !task.done && !task.owner)],
      ["Zugewiesen", "owned", tasks.filter(task => !task.done && task.owner)],
      ["Erledigt", "closed", tasks.filter(task => task.done)],
    ];
    return `<div class="lanes">${groups.map(([label, key, items]) => `<section class="lane ${key}">
      <header><h2>${label}</h2><span>${items.length}</span></header>
      ${ranked(items).map(task => `<article class="ticket">
        <div class="ticket-meta"><span>${dueLabel(task.due)}</span><span>Priorität ${priority(task)}</span></div>
        ${name(task)}
        <div class="ticket-footer"><span>${task.owner ? escape(task.owner) : `${task.minutes} Min.`}</span>${actionFor(task)}</div>
      </article>`).join("") || empty("Hier sind keine Aufgaben.")}
    </section>`).join("")}</div>`;
  }

  function focus() {
    const open = ranked(tasks.filter(task => !task.done));
    const item = open.find(task => task.id === current) || open[0];
    if (item) current = item.id;
    const completed = tasks.filter(task => task.done);
    const reason = item ? reasons(item).slice(0, 3).join(" · ") : "";
    return `<div class="focus-progress"><progress value="${completed.length}" max="${Math.max(tasks.length, 1)}" aria-label="Erledigte Aufgaben"></progress>
      <span>${completed.length} von ${tasks.length} erledigt</span></div>
      ${item ? `<section class="focus-hero">
        <div class="focus-number"><strong>${priority(item)}</strong><span>Priorität</span></div>
        <div class="focus-main"><p class="focus-meta">${escape(places[item.room].name)} · ${item.minutes} Min. · ${escape(ownerLabel(item))}</p>
        <h2>${escape(item.title)}</h2>${reason ? `<p>${escape(reason)}</p>` : ""}
        <div class="actions">${button("Erledigen", "toggle", item.id, "primary")}
          ${button("Später", "skip", item.id)}${button("Details", "details", item.id, "plain")}</div></div>
      </section>` : empty("Alle Aufgaben sind erledigt.")}
      <section class="focus-queue"><h2>Danach</h2>${open.filter(task => task.id !== item?.id).map(task =>
        `<div class="queue-row">${name(task, "focus-task")}<span>${task.minutes} Min.</span></div>`).join("") || empty("Keine weiteren offenen Aufgaben.")}</section>
      ${completed.length ? `<details class="focus-done"><summary>Erledigte Aufgaben (${completed.length})</summary>
        ${completed.map(task => `<div class="queue-row">${name(task)}${actionFor(task)}</div>`).join("")}</details>` : ""}`;
  }

  function ledger() {
    const query = document.querySelector("#search").value.trim().toLocaleLowerCase("de");
    const status = document.querySelector("#status").value;
    const owner = document.querySelector("#owner").value;
    const items = ranked(tasks.filter(task =>
      (!query || task.title.toLocaleLowerCase("de").includes(query)) &&
      (status === "all" || task.done === (status === "done")) &&
      (owner === "all" || owner === task.owner)));
    const values = { title: task => task.title, priority, due: task => task.due ?? Infinity, minutes: task => task.minutes };
    const value = values[sort.key];
    items.sort((a, b) => {
      const left = value(a), right = value(b);
      const order = typeof left === "string" ? left.localeCompare(right, "de") :
        left === right ? 0 : left < right ? -1 : 1;
      return order * (sort.reverse ? -1 : 1);
    });
    const heading = (label, key) => `<th scope="col"${sort.key === key ? ` aria-sort="${sort.reverse ? "descending" : "ascending"}"` : ""}>
      ${button(label + (sort.key === key ? sort.reverse ? " ↓" : " ↑" : ""), "sort", key, "plain")}</th>`;
    return `<p class="table-count">${items.length} von ${tasks.length} Aufgaben</p>
      <div class="table-wrap"><table aria-label="Aufgaben">
        <thead><tr>${heading("Aufgabe", "title")}${heading("Priorität", "priority")}${heading("Fälligkeit", "due")}
          ${heading("Aufwand", "minutes")}<th scope="col">Zuständigkeit</th><th scope="col">Status</th><th scope="col">Aktion</th></tr></thead>
        <tbody>${items.map(task => `<tr><th scope="row">${name(task)}</th>
          <td class="numeric">${priority(task)}</td><td>${shortDate(task.due)}</td><td class="numeric">${task.minutes} Min.</td>
          <td>${escape(task.owner || "–")}</td><td><span class="state ${task.done ? "done" : ""}">${task.done ? "Erledigt" : "Offen"}</span></td>
          <td>${actionFor(task)}</td></tr>`).join("") || '<tr><td colspan="7">Keine passenden Aufgaben.</td></tr>'}</tbody>
      </table></div>`;
  }

  function rooms() {
    const grid = `<div class="room-grid">${places.map((place, index) => {
      const open = tasks.filter(task => task.room === index && !task.done).length;
      return `<button class="room-card ${place.tone}" data-action="room" data-id="${index}" aria-pressed="${activeRoom === index}">
        <span class="room-icon" aria-hidden="true">${place.icon}</span>
        <strong>${escape(place.name)}</strong><span>${open} offen</span>
      </button>`;
    }).join("")}</div>`;
    if (activeRoom === null) return grid;
    const all = ranked(tasks.filter(task => task.room === activeRoom));
    const place = places[activeRoom];
    const list = items => items.map(task => `<div class="room-row"><div>${name(task)}<p>${dueLabel(task.due)} · ${task.minutes} Min. · ${escape(ownerLabel(task))}</p></div>${actionFor(task)}</div>`).join("");
    const done = all.filter(task => task.done);
    return `${grid}<section class="room-detail ${place.tone}">
      <header><h2>${escape(place.name)}</h2>${button("＋ Aufgabe im Raum", "new", null, "primary")}</header>
      ${list(all.filter(task => !task.done)) || empty("In diesem Raum ist gerade nichts offen.")}
      ${done.length ? `<details><summary>Erledigt (${done.length})</summary>${list(done)}</details>` : ""}
    </section>`;
  }

  const renderers = { agenda, board, focus, ledger, rooms };
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-labelledby", "editor-title");
  const announcement = document.createElement("p");
  announcement.className = "sr-only";
  announcement.setAttribute("role", "status");
  document.body.append(dialog, announcement);

  function render() {
    content.innerHTML = renderers[view]();
    document.querySelectorAll("[data-filter]").forEach(item =>
      item.setAttribute("aria-pressed", String(item.dataset.filter === filter)));
  }

  function showEditor(task, trigger) {
    const isNew = !task;
    const editing = task || { id: "", title: "", room: activeRoom ?? 0, due: null,
      minutes: 15, effort: 1, owner: "", important: false, urgent: false, done: false };
    const options = (values, selected) => values.map(([value, label]) =>
      `<option value="${escape(value)}"${value === selected ? " selected" : ""}>${escape(label)}</option>`).join("");
    const isoDate = due => due === null ? "" : [
      dateAt(due).getFullYear(), String(dateAt(due).getMonth() + 1).padStart(2, "0"),
      String(dateAt(due).getDate()).padStart(2, "0"),
    ].join("-");
    dialog.innerHTML = `<form id="editor" data-id="${editing.id}">
      <header><h2 id="editor-title">${isNew ? "Neue Aufgabe" : "Aufgabe bearbeiten"}</h2>${button("Schließen", "close", null, "plain")}</header>
      ${isNew ? "" : `<p class="editor-info">Priorität ${priority(editing)} · ${points(editing)} Punkte${reasons(editing).length ? `<br>${escape(reasons(editing).join(" · "))}` : ""}</p>`}
      <label>Titel<input name="title" value="${escape(editing.title)}" maxlength="100" required autofocus></label>
      <div class="form-pair"><label>Raum<select name="room">${options(places.map((place, index) => [index, place.name]), editing.room)}</select></label>
      <label>Zuständigkeit<select name="owner">${options([["", "Nicht zugewiesen"], ...people.map(person => [person, person])], editing.owner)}</select></label></div>
      <div class="form-pair"><label>Fälligkeit<input type="date" name="date" value="${isoDate(editing.due)}"></label>
      <label>Aufwand in Minuten<input type="number" name="minutes" value="${editing.minutes}" min="1" max="600" required></label></div>
      <label>Anstrengung<select name="effort">${options([1, 2, 3, 4, 5].map(value => [value, value]), editing.effort)}</select></label>
      <div class="actions"><label class="check"><input type="checkbox" name="urgent"${editing.urgent ? " checked" : ""}>Dringend</label>
        <label class="check"><input type="checkbox" name="important"${editing.important ? " checked" : ""}>Wichtig</label></div>
      <footer class="actions"><button type="submit" class="primary">Speichern</button>
        ${isNew ? "" : button(editing.done ? "Wieder öffnen" : "Erledigen", "toggle", editing.id)}
        ${isNew || editing.done || editing.owner ? "" : button("Übernehmen", "claim", editing.id)}</footer>
    </form>`;
    dialog.querySelectorAll("button[data-action]").forEach(item => { item.type = "button"; });
    lastTrigger = trigger;
    dialog.showModal();
  }

  function update(message, trigger) {
    const action = trigger?.dataset.action;
    const id = trigger?.dataset.id;
    const filterKey = trigger?.dataset.filter;
    render();
    if (message) announcement.textContent = message;
    if (!trigger || trigger.isConnected) return;
    const replacement = [...document.querySelectorAll("[data-action], [data-filter]")].find(item =>
      filterKey ? item.dataset.filter === filterKey : item.dataset.action === action && item.dataset.id === id);
    const fallback = content.querySelector(".task-name") || document.querySelector("[data-action='new']");
    (replacement || fallback)?.focus();
  }

  document.addEventListener("click", event => {
    const trigger = event.target.closest("button[data-action],button[data-filter]");
    if (!trigger) return;
    if (trigger.dataset.filter) {
      filter = trigger.dataset.filter;
      update("", trigger);
      return;
    }
    const { action, id } = trigger.dataset;
    const task = tasks.find(item => item.id === Number(id));
    if (action === "details" || action === "new") { showEditor(task, trigger); return; }
    if (action === "close") { dialog.close(); return; }
    let message = "";
    if (action === "claim" && task) {
      task.owner = "Alex";
      message = `${task.title} übernommen.`;
    } else if (action === "toggle" && task) {
      task.done = !task.done;
      message = `${task.title}: ${task.done ? "erledigt" : "wieder offen"}.`;
    } else if (action === "reset") {
      tasks = structuredClone(initial);
      current = activeRoom = null;
      filter = "all";
      sort = { key: "priority", reverse: true };
      for (const [selector, value] of [["#search", ""], ["#status", "all"], ["#owner", "all"]]) {
        const field = document.querySelector(selector);
        if (field) field.value = value;
      }
      message = "Beispieldaten zurückgesetzt.";
    } else if (action === "room") {
      activeRoom = Number(id);
    } else if (action === "sort") {
      sort = { key: id, reverse: sort.key === id ? !sort.reverse : id === "priority" };
    } else if (action === "focus-task") {
      current = task?.id;
      message = `${task?.title} im Fokus.`;
    } else if (action === "skip") {
      const open = ranked(tasks.filter(item => !item.done));
      current = open[(open.findIndex(item => item.id === current) + 1) % open.length]?.id;
    }
    const target = dialog.open ? lastTrigger : trigger;
    if (dialog.open) dialog.close();
    update(message, target);
  });

  dialog.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.target;
    const data = Object.fromEntries(new FormData(form));
    const title = data.title.trim();
    const titleField = form.elements.namedItem("title");
    if (!title) {
      titleField.setCustomValidity("Gib einen Titel ein.");
      titleField.reportValidity();
      titleField.addEventListener("input", () => titleField.setCustomValidity(""), { once: true });
      return;
    }
    const task = tasks.find(item => item.id === Number(form.dataset.id));
    const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const due = data.date ? (Date.parse(data.date) - todayUtc) / 86_400_000 : null;
    const fields = { title, room: Number(data.room), due, minutes: Number(data.minutes),
      effort: Number(data.effort), urgent: Boolean(data.urgent), important: Boolean(data.important), owner: data.owner };
    if (task) Object.assign(task, fields);
    else tasks.push({ ...fields, id: Math.max(...tasks.map(item => item.id), 0) + 1, done: false });
    dialog.close();
    update(`${title} gespeichert.`, lastTrigger);
  });
  dialog.addEventListener("close", () => { if (lastTrigger?.isConnected) lastTrigger.focus(); });

  for (const [selector, event] of [["#search", "input"], ["#status", "change"], ["#owner", "change"]]) {
    document.querySelector(selector)?.addEventListener(event, render);
  }
  for (const [selector, option] of [["[data-weekday]", "weekday"], ["[data-day]", "day"], ["[data-month]", "month"]]) {
    const entry = document.querySelector(selector);
    if (entry) entry.textContent = format(today, { [option]: option === "day" ? "numeric" : "long" });
  }
  render();
})();

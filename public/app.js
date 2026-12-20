const $ = (s) => document.querySelector(s),
  app = $("#app"),
  modal = $("dialog");
let s,
  d,
  jobs,
  page = 0,
  search = "",
  filter = "",
  busy = false,
  timer;
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (n) => `<i data-lucide="${n}"></i>`;
const brand = '<strong class="brand"><b>↗</b>zeram</strong>';
const btn = (a, label, i = "", cl = "", id = "") =>
  !controlAllowed(a, id)
    ? ""
    : `<button type="button" data-a="${a}" data-id="${id}" class="${cl}">${i ? icon(i) : ""}${label}</button>`;
const nav = [
  "Overview",
  "Shipments",
  "Fleet & Drivers",
  "GST & Compliance",
  "Finance & Accounting",
  "Payments & Collections",
  "AI & Automations",
  "Communications & Support",
  "Analytics & Intelligence",
  "Team & Access",
  "Activity log",
  "Customers",
  "Reports & exports",
  "Company & account",
  "Customer ledger",
  "Companies",
];
const icons = [
  "layout-dashboard",
  "package",
  "truck",
  "file-check-2",
  "wallet",
  "credit-card",
  "sparkles",
  "messages-square",
  "chart-no-axes-combined",
  "users",
  "history",
  "contact",
  "download",
  "settings",
  "book-open",
  "building-2",
];
const money = (n) =>
  "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const sum = (list, fn = (x) => x.amount) => list.reduce((a, x) => a + fn(x), 0);
const day = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
const date = (x) =>
  new Date(x + "T12:00").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const states = ["Booked", "In transit", "Delivered"];
const late = (j) => j.status !== "Delivered" && j.due < day();
const pill = (x) => `<span class="pill p${states.indexOf(x)}">${x}</span>`;
function toast(msg) {
  clearTimeout(timer);
  let t = $("#toast");
  (modal.open ? modal : document.body).append(t);
  t.textContent = msg;
  t.hidden = false;
  timer = setTimeout(() => (t.hidden = true), 4000);
}
modal.onclose = () => {
  if (modal.querySelector("#toast")) document.body.append($("#toast"));
};
async function api(a, b = {}) {
  const r = await fetch("/api/" + a, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Zeram": "1" },
    body: JSON.stringify({ workspace: s?.id, ...b, version: s?.version }),
  });
  if (r.status === 429) throw Error("Too many attempts. Please try later.");
  const x = await r.json();
  if (r.status === 401 && a !== "login") {
    modal.close();
    auth();
    return null;
  }
  if (!r.ok) throw Error(x.error || "Please try again");
  return x;
}
async function load(target) {
  const next = await api("state", { workspace: target || s?.id });
  if (target && next) resetWorkspace();
  s = next;
  if (!s) return;
  d = s.data;
  jobs = d.jobs.map((j) => {
    let gross = Math.round(j.freight * (100 + j.tax)) / 100,
      paid = sum(d.payments.filter((p) => p.job === j.id));
    return {
      ...j,
      gross,
      paid,
      balance: Math.round((gross - paid) * 100) / 100,
    };
  });
  render();
}
async function save(a, b) {
  if (busy) return;
  busy = true;
  document.body.classList.add("busy");
  try {
    const result = await api(a, b);
    if (!result) return;
    if (a === "logout") {
      modal.close();
      auth();
      return;
    }
    try {
      await load(result.workspace);
    } catch {
      toast("Saved. Refresh to see your changes.");
      return;
    } finally {
      modal.close();
    }
    if (result.token)
      return popup(
        "Customer tracking",
        "<p>Valid for seven days. Includes route, status, checkpoints, vehicle and driver name" +
          (b.includePhone ? " and phone" : "") +
          '. A new link replaces the previous one.</p><input id="url" readonly value="' +
          esc(location.origin + "/#track/" + result.token) +
          '">' +
          btn("copy", "Copy link", "copy", "primary"),
      );
    if (!["login", "demo", "register"].includes(a)) toast("Changes saved");
  } catch (e) {
    toast(e.message);
  } finally {
    busy = false;
    document.body.classList.remove("busy");
  }
}
function field(name, label, type = "text", value = "", extra = "") {
  return `<label>${label}${Array.isArray(type) ? `<select name="${name}">${type.map((x) => "<option>" + x + "</option>").join("")}</select>` : `<input name="${name}" type="${type}" value="${esc(value)}" ${extra.includes("pattern") ? "" : "required"} ${type === "password" ? 'minlength="10" maxlength="128"' : type === "number" ? 'step=".01"' : 'maxlength="180"'} ${extra}>`}</label>`;
}
const form = (a, fields, label, id = "") =>
  `<form data-a="${a}" data-id="${id}">${fields}<button class="primary">${label}${icon("arrow-right")}</button></form>`;
function auth(reg = false) {
  resetRanges();
  sideOffset = 0;
  queueKey = "";
  s = d = jobs = null;
  page = 0;
  search = filter = "";
  app.innerHTML = `<main class="auth"><section>${brand}<div><small>ZERAM &nbsp; / &nbsp; TRANSPORT MANAGEMENT</small><h1>Every load.<br>Every rupee.<br><em>One workspace.</em></h1></div><div class="road"><span>● &nbsp; Mumbai</span>${icon("truck")}<span>Delhi &nbsp; ●</span></div></section><article><div><h1>${reg ? "Create workspace" : "Welcome back"}</h1><p>${reg ? "Set up your company as its first admin." : "Sign in to your logistics workspace."}</p>${form(reg ? "register" : "login", (reg ? field("company", "Company") + field("name", "Full name") : "") + field("email", "Work email", "email") + field("password", "Password · 10+ characters", "password"), reg ? "Create workspace" : "Sign in")}${btn(reg ? "login" : "register", reg ? "Back to sign in" : "Create a company workspace", "", "link")}${btn("demo", "Explore a sample workspace", "play", "wide")}</div></article></main>`;
  paint();
}
function paint() {
  lucide.createIcons();
}
const empty = '<p class="empty">No records to show.</p>';
const table = (heads, rows) =>
  rows.length
    ? `<div class="scroll"><table><thead><tr>${heads
        .split("|")
        .map((h) => "<th>" + h + "</th>")
        .join(
          "",
        )}</tr></thead><tbody>${rows.map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`
    : empty;
const panel = (title, body, action = "") =>
  `<section class="card"><header><h3>${title}</h3>${action}</header>${body}</section>`;
const metrics = (arr) =>
  '<div class="stats">' +
  arr
    .map(([title, v, i, target], k) => {
      const label = `<span class="metric"><b class="tone${k}">${icon(i)}</b>${title}</span><strong>${v}</strong>`;
      return target === undefined || !allowed(1)
        ? '<section class="card">' + label + "</section>"
        : btn("overview", label, "", "card metricLink", target);
    })
    .join("") +
  "</div>";
const open = (j) =>
  allowed(1)
    ? btn("detail", "ZR-" + j.number, "", "link", j.id)
    : "ZR-" + j.number;
function shipments(list) {
  return table(
    "Shipment|Customer|Route|Delivery due|Status|Balance" + (s.ops ? "|" : ""),
    list.map((j) => [
      open(j),
      esc(j.customer),
      esc(j.origin) + " → " + esc(j.destination),
      date(j.due) + (late(j) ? " ⚠️" : ""),
      pill(j.status),
      money(j.balance),
      ...(s.ops ? [btn("repeat", "Repeat", "copy", "link", j.id)] : []),
    ]),
  );
}
function charts(jobsToChart = jobs) {
  const jobs = jobsToChart;
  const days = Array.from({ length: 14 }, (_, i) => day(i - 13)),
    counts = days.map((dt) =>
      sum(
        jobs.filter((j) => j.created === dt),
        (j) => j.freight,
      ),
    ),
    max = Math.max(1, ...counts);
  const seg = states.map((x) => jobs.filter((j) => j.status === x).length),
    pct = (n) => (100 * n) / (jobs.length || 1);
  return `<div class="charts">${panel("Freight booked", `<div class="plot"><strong>${money(sum(counts, (x) => x))}</strong><div class="bars">${counts.map((x, i) => `<div title="${date(days[i])} · ${money(x)}"><b style="height:${(100 * x) / max}%"></b><small>${days[i].slice(-2)}</small></div>`).join("")}</div></div>`, "<small>Last 14 days</small>")}${panel("Shipment status", `<div class="donut"><div style="background:conic-gradient(#f5ae50 ${pct(seg[0])}%,#6285ee 0 ${pct(seg[0] + seg[1])}%,#119982 0 ${pct(sum(seg, (x) => x))}%,#edf1f2 0)"><strong>${jobs.length}<small>Total</small></strong></div><article>${states.map((x, i) => btn("status", pill(x) + " <b>" + seg[i] + "</b>", "", "", i)).join("")}</article></div>`)}</div>`;
}
function forecast() {
  const dates = Array.from({ length: 28 }, (_, i) => day(i - 28));
  const counts = dates.map((dt) => jobs.filter((j) => j.created === dt).length);
  if (
    !jobs.some((j) => j.created <= dates[0]) ||
    counts.filter(Boolean).length < 7
  )
    return panel(
      "Booking forecast",
      "<p>Needs 28 days of history and bookings on at least 7 days in that period.</p>",
    );
  const mean = sum(counts, (x) => x) / 28;
  let slope = 0;
  counts.forEach((v, i) => {
    slope += ((i - 13.5) * (v - mean)) / 1827;
  });
  const estimate = Math.round(
    Array.from({ length: 7 }, (_, i) =>
      Math.max(0, mean + slope * (14.5 + i)),
    ).reduce((a, b) => a + b, 0),
  );
  return panel(
    "Booking forecast",
    "<p><b>About " +
      estimate +
      " shipments over 7 days starting today.</b> Linear regression on the last 28 complete days of workspace bookings. This estimate excludes seasonality and holidays.</p>",
  );
}
function content() {
  const total = sum(jobs, (j) => j.gross),
    due = sum(jobs, (j) => j.balance),
    expenses = sum(d.expenses),
    over = jobs.filter(late);
  const finance = metrics([
    ["Billed", money(total), "receipt"],
    ["Collected", money(sum(d.payments)), "wallet"],
    ["Outstanding", money(due), "clock"],
    ["Expenses", money(expenses), "fuel"],
  ]);
  const selectedTask = taskGroups().find((g) => g.label === filter);
  const list = jobs.filter(
    (j) =>
      (!search ||
        [
          j.customer,
          j.origin,
          j.destination,
          j.driver,
          j.driverPhone || "",
          j.vehicle,
          "ZR-" + j.number,
        ]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      inRange(j[shipmentBasis], shipmentRange) &&
      (!filter ||
        (filter === "Outstanding" && j.balance > 0) ||
        j.status === filter ||
        (filter === "Late" && late(j)) ||
        selectedTask?.match(j)),
  );
  switch (page) {
    case 0:
      const overview = jobs.filter((j) =>
        inRange(j[shipmentBasis], shipmentRange),
      );
      return (
        rangeBar(true) +
        metrics([
          ["Total shipments", overview.length, "package", ""],
          [
            "In transit",
            overview.filter((j) => j.status === states[1]).length,
            "truck",
            "In transit",
          ],
          [
            "Delivered",
            overview.filter((j) => j.status === states[2]).length,
            "circle-check",
            "Delivered",
          ],
          [
            "Outstanding",
            money(sum(overview, (j) => j.balance)),
            "wallet",
            "Outstanding",
          ],
        ]) +
        '<div class="shortcuts">' +
        btn("nav", "Customer ledger", "book-open", "", 14) +
        btn("nav", "Simple report", "file-text", "", 12) +
        "</div>" +
        taskPanel() +
        charts(overview) +
        panel(
          "Recent shipments",
          shipments(overview.slice(0, 6)),
          btn("overview", "View all →", "", "link"),
        )
      );
    case 1:
      return (
        rangeBar(true) +
        panel(
          "Shipments · " + list.length,
          shipments(list),
          '<select aria-label="Shipment status" id="filter">' +
            [
              "",
              ...states,
              "Outstanding",
              "Late",
              ...taskGroups()
                .map((g) => g.label)
                .filter((x) => x !== "Late"),
            ]
              .map(
                (x) =>
                  '<option value="' +
                  x +
                  '" ' +
                  (filter === x ? "selected" : "") +
                  ">" +
                  (x || "All statuses") +
                  "</option>",
              )
              .join("") +
            "</select>",
        )
      );
    case 2:
      return (
        directory(false) +
        panel(
          "Vehicle assignments",
          table(
            "Vehicle|Driver|Phone|Shipment|Route|Status",
            jobs.map((j) => [
              esc(j.vehicle),
              esc(j.driver),
              esc(j.driverPhone || "—"),
              open(j),
              esc(j.origin) + " → " + esc(j.destination),
              pill(j.status),
            ]),
          ),
        )
      );
    case 3:
      return panel(
        "GST register",
        table(
          "Shipment|GSTIN|E-way bill|Taxable|Rate|GST|",
          jobs.map((j) => [
            open(j),
            esc(j.gstin) || "—",
            esc(j.eway) || "—",
            money(j.freight),
            j.tax + "%",
            money(j.gross - j.freight),
            s.finance ? btn("docs", "Edit", "", "", j.id) : "",
          ]),
        ),
      );
    case 4:
      return (
        finance +
        panel(
          "Freight invoices",
          table(
            "Invoice|Customer|Freight|GST|Total|",
            jobs.map((j) => [
              open(j),
              esc(j.customer),
              money(j.freight),
              money(j.gross - j.freight),
              money(j.gross),
              btn("detail", "Preview", "printer", "", j.id),
            ]),
          ),
        ) +
        panel(
          "Expenses",
          table(
            "Date|Shipment|Description|Amount",
            d.expenses.map((e) => [
              date(e.date),
              e.job ? open(jobs.find((j) => j.id === e.job)) : "General",
              esc(e.description),
              money(e.amount),
            ]),
          ),
          s.finance ? btn("expense", "Expense", "plus") : "",
        )
      );
    case 5:
      return (
        finance +
        collectionPanel() +
        panel(
          "Open balances",
          table(
            "Shipment|Customer|Invoice|Paid|Balance|",
            jobs
              .filter((j) => j.balance)
              .map((j) => [
                open(j),
                esc(j.customer),
                money(j.gross),
                money(j.paid),
                money(j.balance),
                s.finance ? btn("pay", "Record payment", "", "", j.id) : "",
              ]),
          ),
        ) +
        panel(
          "Receipts",
          table(
            "Date|Reference|Shipment|Amount",
            d.payments.map((p) => [
              date(p.date),
              esc(p.reference),
              open(jobs.find((j) => j.id === p.job)),
              money(p.amount),
            ]),
          ),
        )
      );
    case 6:
      return (
        forecast() +
        panel(
          "Automatic delay alerts",
          "<p>Rule • Flag undelivered shipments after their due date (IST). Alerts appear on the workspace bell.</p>" +
            (d.alerts ? shipments(over) : ""),
          s.lead ? btn("alerts", d.alerts ? "Turn off" : "Turn on") : "",
        ) +
        panel(
          "Suggested follow-ups",
          shipments(
            jobs
              .filter((j) => j.balance && j.status === "Delivered")
              .sort((a, b) => b.balance - a.balance)
              .slice(0, 5),
          ),
          "<small>Largest unpaid deliveries</small>",
        )
      );
    case 7:
      return panel(
        "Internal support inbox",
        table(
          "Opened|By|Request|Resolution",
          d.tickets.map((t) => [
            date(t.date),
            esc(t.name),
            esc(t.subject),
            esc(t.reply) ||
              (s.lead ? btn("resolve", "Reply", "", "", t.id) : "Open"),
          ]),
        ),
        s.m.role !== "Viewer" ? btn("ticket", "New ticket", "plus") : "",
      );
    case 8:
      return (
        charts() +
        panel(
          "Customer performance",
          table(
            "Customer|Shipments|Delivered|Billed|Outstanding",
            [...new Set(jobs.map((j) => j.customer))].map((n) => {
              let l = jobs.filter((j) => j.customer === n);
              return [
                esc(n),
                l.length,
                l.filter((j) => j.status === "Delivered").length,
                money(sum(l, (j) => j.gross)),
                money(sum(l, (j) => j.balance)),
              ];
            }),
          ),
        )
      );
    case 9:
      return panel(
        "Team directory",
        table(
          "Name|Email|Role|Created by|Access|",
          s.team.map((u) => [
            esc(u.name),
            esc(u.email),
            u.role,
            esc(s.team.find((x) => x.id === u.parent)?.name) || "—",
            u.active ? "Active" : "Disabled",
            s.lead && u.id !== s.m.id && u.role !== "Admin"
              ? '<div class="rowActions">' +
                (s.m.role === "Admin"
                  ? btn(
                      "permissions",
                      "Menus · " + u.menus.length,
                      "list-checks",
                      "",
                      u.id,
                    )
                  : "") +
                btn("toggle", u.active ? "Disable" : "Enable", "", "", u.id) +
                "</div>"
              : "",
          ]),
        ),
        s.demo
          ? "<small>Team creation requires a real workspace</small>"
          : s.lead
            ? btn("member", "Add user", "user-plus")
            : "",
      );
    case 11:
      return directory(true);
    case 15:
      return companiesPage();
    case 12:
      return reports();
    case 14:
      return ledger();
    case 13:
      return settings();
    case 10:
      return panel(
        "Workspace history",
        table(
          "Time|User|Action|Details",
          d.log.map((l) => [
            new Date(l.time).toLocaleString(),
            esc(l.name),
            esc(l.action),
            esc(l.detail),
          ]),
        ),
      );
  }
}
function render() {
  rememberMenu();
  if (!allowed(page)) page = s.menus[0];
  app.innerHTML = `<aside>${brand}<div class="company">${icon("building-2")}<b>${esc(s.name)}</b></div><nav>${navigation()}</nav><footer><div><b>${esc(s.m.name)}</b><br>${s.m.role}</div>${btn("logout", "Sign out", "log-out")}</footer></aside><main class="dash"><header>${btn("menu", "", "menu", "mobile")}<div class="search">${icon("search")}<input id="search" placeholder="Search shipments, cities, vehicles…" value="${esc(search)}"></div>${s.demo ? "<small>Demo</small>" : ""}${btn("refresh", "", "refresh-cw")}${btn("bell", d.alerts ? jobs.filter(late).length : "", "bell")}<b class="avatar">${esc(s.m.name[0])}</b></header><article><header><div><h1>${nav[page]}</h1><p>${date(day())} &nbsp; · &nbsp; ${esc(s.name)}</p></div>${s.ops && page !== 15 ? btn("book", "New shipment", "plus", "primary") : ""}</header>${content()}</article></main>`;
  paint();
  const menu = $("aside nav");
  menu.scrollTop = sideOffset;
  menu.onscroll = rememberMenu;
  menu.querySelector(".active")?.setAttribute("aria-current", "page");
  $("#search").setAttribute("aria-label", "Search shipments");
  $('[data-a="menu"]').setAttribute("aria-label", "Toggle navigation");
  $('[data-a="refresh"]').setAttribute("aria-label", "Refresh workspace");
  $('[data-a="bell"]')?.setAttribute("aria-label", "View delay alerts");
  if (!allowed(1)) {
    $(".search").hidden = true;
    $("#search").disabled = true;
    document
      .querySelectorAll(".donut button")
      .forEach((el) => (el.disabled = true));
  }
  $("#search").placeholder = "Search shipments, routes, drivers…  /";
  $(".search").insertAdjacentHTML(
    "beforeend",
    '<div id="matches" hidden></div>',
  );
  if (s.expired)
    $(".dash>article").insertAdjacentHTML(
      "afterbegin",
      '<p class="notice">Plan expired · Read-only access. Contact Zeram to renew.</p>',
    );
}
function popup(title, body) {
  document.body.append($("#toast"));
  modal.innerHTML =
    "<header><h2>" +
    title +
    "</h2>" +
    btn("close", "", "x") +
    "</header>" +
    body;
  paint();
  modal.showModal();
  modal
    .querySelector('[data-a="close"]')
    .setAttribute("aria-label", "Close dialog");
  modal.scrollTop = 0;
}
document.onclick = (e) => {
  if (!e.target.closest(".search") && $("#matches"))
    $("#matches").hidden = true;
  if ($("aside.show") && !e.target.closest("aside")) {
    rememberMenu();
    $("aside").classList.remove("show");
    return;
  }
  const ring = e.target.closest(".donut > div");
  if (ring && !busy && allowed(1)) {
    if (e.target.closest("strong"))
      return ($(".metricLink") || $("nav [data-id='1']")).click();
    const box = ring.getBoundingClientRect();
    const part =
      (Math.atan2(
        e.clientX - box.left - box.width / 2,
        box.top + box.height / 2 - e.clientY,
      ) /
        (2 * Math.PI) +
        1) %
      1;
    const buttons = [...ring.parentElement.querySelectorAll("[data-a=status]")];
    const counts = buttons.map((b) => Number(b.querySelector("b").textContent));
    let offset = part * sum(counts, (x) => x);
    return buttons.find((_, i) => (offset -= counts[i]) < 0)?.click();
  }
  const el = e.target.closest("button[type=button]");
  if (!el || busy) return;
  const { a, id } = el.dataset,
    j = jobs?.find((x) => x.id === id);
  if (s && !controlAllowed(a, id)) return;
  if (["register", "login"].includes(a)) return auth(a === "register");
  if (["demo", "logout", "toggle", "alerts"].includes(a))
    return save(a, { id });
  if (a === "nav" || a === "status" || a === "overview") {
    rememberMenu();
    if (a === "nav" && page === +id && !search && !filter) {
      $("aside").classList.remove("show");
      return;
    }
    page = a === "nav" ? +id : 1;
    filter = a === "status" ? states[id] : a === "overview" ? id : "";
    if (a === "nav" && ![0, 1].includes(page)) {
      shipmentRange = null;
      shipmentBasis = "created";
    }
    search = "";
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (a === "menu") {
    rememberMenu();
    if ($("aside").classList.toggle("show"))
      $("aside nav").scrollTop = sideOffset;
    return;
  }
  if (a === "refresh") return load().catch((e) => toast(e.message));
  if (a === "bell") {
    page = 6;
    return render();
  }
  if (a === "close") return modal.close();
  if (a === "print") return window.print();
  const f = field;
  function show(title, fields, label = "Save") {
    popup(title, form(a, fields, label, id));
  }
  switch (a) {
    case "workspace":
      return switchCompany(id);
    case "onboard":
      return show(
        "Onboard company",
        f("company", "Company name") +
          f("address", "Office address") +
          f("phone", "Office phone", "tel"),
        "Create & manage team",
      );
    case "checkMenus":
      modal
        .querySelectorAll("[name=menus]")
        .forEach((input) => (input.checked = id === "all"));
      return;
    case "permissions": {
      const member = s.team.find((u) => u.id === id);
      return show(
        "Access · " + esc(member.name),
        accessPicker(member.menus),
        "Save permissions",
      );
    }
    case "reloadTracking":
      return location.reload();
    case "trackTab":
      for (const tab of document.querySelectorAll("[data-a=trackTab]")) {
        const chosen = tab.dataset.id === id;
        tab.classList.toggle("selected", chosen);
        tab.setAttribute("aria-pressed", String(chosen));
        document.getElementById(tab.dataset.id).hidden = !chosen;
      }
      return;
    case "range":
      return applyRange(id);
    case "queue":
      queueKey = id;
      $("#tasks").outerHTML = taskPanel();
      paint();
      return;
    case "allTasks":
      page = 1;
      filter = queueKey;
      search = "";
      render();
      window.scrollTo(0, 0);
      return;
    case "reminder":
      return reminder(j);
    case "copyReminder":
      return navigator.clipboard
        .writeText($("#message").value)
        .then(() => toast("Reminder copied"))
        .catch(() => $("#message").select());
    case "repeat":
      return reuse(j);
    case "dispatchCheck":
      return popup(
        "Dispatch ZR-" + j.number,
        "<p>" +
          esc(j.origin) +
          " → " +
          esc(j.destination) +
          "</p><p>" +
          esc(j.vehicle) +
          " · " +
          esc(j.driver) +
          "</p>" +
          btn("advance", "Confirm dispatch", "truck", "primary", id),
      );
    case "customer":
    case "vehicle": {
      const customer = a === "customer",
        x = (customer ? d.customers : d.fleet).find((y) => y.id === id) || {};
      return show(
        customer ? "Customer" : "Vehicle",
        f(
          "name",
          customer ? "Business name" : "Vehicle number",
          "text",
          x.name,
        ) +
          (customer
            ? f("contact", "Contact person & phone", "text", x.contact) +
              f("address", "Billing address", "text", x.address) +
              gst(x.gstin)
            : driverFields(x) +
              f("kind", "Vehicle type / capacity", "text", x.kind) +
              f("renewal", "Next document renewal", "date", x.renewal)),
      );
    }
    case "profile":
      return show(
        "Company details",
        f("company", "Company name", "text", s.name) +
          f("address", "Office address", "text", d.profile.address) +
          f("phone", "Office phone", "text", d.profile.phone) +
          gst(d.profile.gstin) +
          f(
            "bank",
            "Payment instructions (optional)",
            "text",
            d.profile.bank,
            'pattern=".*"',
          ),
      );
    case "password":
      return show(
        "Change password",
        f("current", "Current password", "password") +
          f("password", "New password · 10+ characters", "password"),
      );
    case "checkpoint":
      return show(
        "Update tracking",
        f("checkpoint", "Public location / update", "text", j.checkpoint),
      );
    case "cancel":
      return show(
        "Cancel ZR-" + j.number,
        f("reason", "Cancellation reason"),
        "Confirm cancellation",
      );
    case "proof":
      return show(
        "Attach signed POD",
        '<label>JPEG, PNG or PDF · up to 2 MB<input type="file" required accept="image/jpeg,image/png,application/pdf"></label>',
        "Upload",
      );
    case "download":
      return api(a, { id })
        .then((x) => {
          if (!x) return;
          const types = {
            png: "image/png",
            jpg: "image/jpeg",
            pdf: "application/pdf",
          };
          if (!Object.hasOwn(types, x.kind) || !x.body)
            throw new Error("Missing proof");
          download(
            "POD-" + j.number + "." + x.kind,
            Uint8Array.from(atob(x.body), (c) => c.charCodeAt(0)),
            types[x.kind],
          );
        })
        .catch(() =>
          toast(
            "Could not download POD. Refresh the workspace and retry. If it still fails, contact your admin about ZR-" +
              j.number +
              ".",
          ),
        );
    case "share":
      return save(a, { id, includePhone: !!$("#includePhone")?.checked });
    case "revoke":
      return save(a, { id });
    case "copy":
      return navigator.clipboard
        .writeText($("#url").value)
        .then(() => toast("Copied"))
        .catch(() => $("#url").select());
    case "export":
      return exportRows(id);
    case "edit":
    case "book":
      return show(
        j ? "Edit ZR-" + j.number : "New shipment",
        (!j && jobs.length ? recentPicker() : "") +
          f("customer", "Customer", "text", j?.customer, 'list="clients"') +
          choices("clients", d.customers) +
          '<div class="pair">' +
          f("origin", "From", "text", j?.origin) +
          f("destination", "To", "text", j?.destination) +
          f("vehicle", "Vehicle number", "text", j?.vehicle, 'list="trucks"') +
          choices("trucks", d.fleet) +
          driverFields(j) +
          f("freight", "Freight (₹)", "number", j?.freight, 'min=".01"') +
          f("tax", "GST (%)", "number", j?.tax, 'min="0" max="100"') +
          "</div>" +
          f(
            "cargo",
            "Goods / weight (optional)",
            "text",
            j?.cargo,
            'pattern=".*"',
          ) +
          f("due", "Delivery due", "date", j?.due || day()) +
          '<output id="quote" aria-live="polite">' +
          (j
            ? "Total · " + money(j.gross)
            : "Enter freight and GST to preview the total") +
          "</output>",
        j ? "Update shipment" : "Book shipment",
      );
    case "member":
      return show(
        "Add user · " + esc(s.name),
        f("name", "Full name") +
          f("email", "Work email", "email") +
          f(
            "role",
            "Role",
            s.m.role === "Admin"
              ? ["Manager", "Operator", "Accountant", "Viewer"]
              : ["Operator", "Accountant", "Viewer"],
          ) +
          f("password", "Password · 10+ characters", "password") +
          accessPicker(),
        "Create user",
      );
    case "docs":
      return show(
        "Shipment documents",
        f(
          "gstin",
          "Customer GSTIN",
          "text",
          j.gstin,
          'pattern="[a-zA-Z0-9]{15}"',
        ) +
          f("eway", "E-way bill number", "text", j.eway, 'pattern="[0-9]{12}"'),
      );
    case "expense":
      return show(
        "New expense",
        f("description", "Description") +
          f("amount", "Amount (₹)", "number", "", 'min=".01"'),
      );
    case "pay":
      return show(
        "Collect · " + money(j.balance),
        f(
          "amount",
          "Received (₹)",
          "number",
          j.balance,
          'min=".01" max="' + j.balance + '"',
        ) + f("reference", "Payment reference"),
      );
    case "ticket":
      return show("New ticket", f("subject", "How can the team help?"));
    case "resolve":
      return show("Resolve ticket", f("reply", "Reply"));
    case "advance":
      return j.status === "Booked"
        ? save(a, { id })
        : show(
            "Confirm delivery",
            f("pod", "Recipient / proof of delivery reference"),
            "Mark delivered",
          );
    case "detail":
      return popup(
        "ZR-" + j.number,
        `<h3>${esc(s.name)} · Freight statement</h3><p>${esc([d.profile.address, d.profile.phone, d.profile.gstin].filter(Boolean).join(" · "))}</p><p>${date(j.created)} &nbsp; ${pill(j.status)}</p>${Object.entries(
          {
            Customer: j.customer,
            Address: j.address,
            Goods: j.cargo,
            Checkpoint: j.checkpoint,
            Dispatched: j.dispatched,
            Delivered: j.delivered,
            GSTIN: j.gstin,
            "E-way bill": j.eway,
            Route: j.origin + " → " + j.destination,
            Vehicle: j.vehicle,
            Driver: j.driver,
            "Driver phone": j.driverPhone,
            Due: date(j.due),
            POD: j.pod,
            Freight: money(j.freight),
            ["GST " + j.tax + "%"]: money(j.gross - j.freight),
            Total: money(j.gross),
            Paid: money(j.paid),
            Balance: money(j.balance),
          },
        )
          .map(
            ([k, v]) =>
              '<div class="line">' + k + "<b>" + esc(v || "—") + "</b></div>",
          )
          .join(
            "",
          )}<p>${esc(d.profile.bank)}</p><footer>${btn("print", "Print", "printer")}${s.finance && j.balance ? btn("pay", "Collect", "", "", id) : ""}${s.ops && j.status !== "Delivered" ? btn("advance", j.status === "Booked" ? "Dispatch" : "Deliver", "", "primary", id) : ""}</footer>${actions(j)}`,
      );
  }
};
document.onsubmit = async (e) => {
  e.preventDefault();
  let { a, id } = e.target.dataset;
  if (a === "proof") {
    const file = e.target.querySelector("input").files[0];
    if (file.size > 2097152) return toast("File must be under 2 MB");
    const reader = new FileReader();
    reader.onload = () => save(a, { id, body: reader.result.split(",")[1] });
    reader.readAsDataURL(file);
    return;
  }
  const data = new FormData(e.target);
  const values = Object.fromEntries(data);
  if (a === "permissions" || a === "member") {
    values.menus = data.getAll("menus").map(Number);
    if (!values.menus.length) return toast("Choose at least one menu");
  }
  save(a, { id, ...values });
};
document.onchange = (e) => {
  if (e.target.id === "customerFilter") {
    ledgerCustomer = e.target.value;
    render();
    return;
  }
  if (e.target.id === "recent" && e.target.value)
    return reuse(
      jobs.find((x) => x.id === e.target.value),
      true,
    );
  if (e.target.name === "vehicle") {
    const vehicle = d.fleet.find((x) => x.name === e.target.value);
    if (vehicle) {
      $("[name=driver]").value = vehicle.driver;
      $("[name=driverPhone]").value = vehicle.driverPhone || "";
    }
  }
  if (e.target.id === "filter") {
    filter = e.target.value;
    render();
  }
};
document.onkeydown = (e) => {
  if (modal.open || !s) return;
  if (e.key === "Escape") {
    rememberMenu();
    $("aside")?.classList.remove("show");
    if ($("#matches")) $("#matches").hidden = true;
  }
  if (
    allowed(1) &&
    e.key === "/" &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey &&
    !e.target.closest("input,textarea,select")
  ) {
    e.preventDefault();
    $("#search").focus();
    $("#search").select();
    return;
  }
  if (e.target.id === "search" && e.key === "Enter") {
    search = e.target.value.trim();
    shipmentRange = null;
    shipmentBasis = "created";
    page = 1;
    filter = "";
    render();
  }
};
(location.hash.startsWith("#track/") ? tracking() : load()).catch((e) => {
  if (location.hash.startsWith("#track/")) {
    app.textContent = e.message;
    return;
  }
  auth();
  toast(e.message);
});

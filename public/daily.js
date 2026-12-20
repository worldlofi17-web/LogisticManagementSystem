let sideOffset = 0,
  queueKey = "";
function rememberMenu() {
  const menu = document.querySelector("aside nav");
  if (menu?.clientHeight) sideOffset = menu.scrollTop;
}
function taskGroups() {
  const now = day();
  return [
    { label: "Late", match: late },
    {
      label: "Due today",
      match: (j) => j.status !== "Delivered" && j.due === now,
    },
    { label: "To dispatch", match: (j) => j.status === "Booked" },
    {
      label: "Unpaid deliveries",
      match: (j) => j.status === "Delivered" && j.balance > 0,
    },
    {
      label: "Missing POD file",
      match: (j) => j.status === "Delivered" && !j.proof && !j.hasProof,
    },
  ];
}
function taskPanel() {
  const groups = taskGroups().map((g) => ({
    ...g,
    items: jobs.filter(
      (j) => inRange(j[shipmentBasis], shipmentRange) && g.match(j),
    ),
  }));
  const group =
    groups.find((g) => g.label === queueKey) ||
    groups.find((g) => g.items.length) ||
    groups[0];
  queueKey = group.label;
  const unpaid = queueKey === "Unpaid deliveries",
    pod = queueKey === "Missing POD file";
  const tabs = groups
    .map((g) =>
      btn(
        "queue",
        g.label + " <b>" + g.items.length + "</b>",
        "",
        g === group ? "selected" : "",
        g.label,
      ),
    )
    .join("");
  const items = group.items.sort((a, b) =>
    unpaid ? b.balance - a.balance : a.due.localeCompare(b.due),
  );
  const rows = items
    .slice(0, 4)
    .map((j) => {
      let action = "";
      if (unpaid && s.finance)
        action =
          btn("pay", "Collect", "", "", j.id) +
          btn("reminder", "Reminder", "", "", j.id);
      else if (pod && s.ops)
        action = btn("proof", "Attach POD", "paperclip", "", j.id);
      else if (!pod && !unpaid && s.ops)
        action =
          j.status === "Booked"
            ? btn("dispatchCheck", "Dispatch", "truck", "", j.id)
            : btn("advance", "Deliver", "check", "", j.id);
      return (
        '<div class="task">' +
        open(j) +
        "<div><b>" +
        esc(j.customer) +
        "</b><small>" +
        esc(j.origin) +
        " → " +
        esc(j.destination) +
        "</small></div><span>" +
        (unpaid ? money(j.balance) : pod ? "Delivered" : "Due " + date(j.due)) +
        '</span><div class="rowActions">' +
        action +
        "</div></div>"
      );
    })
    .join("");
  const renewal = d.fleet.filter((x) => x.renewal <= day(14)).length;
  return (
    '<section class="card" id="tasks"><header><h3>Today’s work</h3>' +
    (items.length > 4
      ? btn("allTasks", "View all " + items.length + " →", "", "link")
      : "") +
    '</header><div class="tabs">' +
    tabs +
    "</div>" +
    (rows || '<p class="empty">Nothing pending here.</p>') +
    (renewal
      ? btn(
          "nav",
          "Vehicle documents due or overdue within 14 days · " + renewal,
          "calendar-clock",
          "notice",
          2,
        )
      : "") +
    "</section>"
  );
}
function collectionPanel() {
  if (!s.finance) return "";
  const accounts = new Map();
  for (const j of jobs) {
    if (!j.balance || j.status !== "Delivered") continue;
    if (!accounts.has(j.customer))
      accounts.set(j.customer, { job: j, count: 0, amount: 0 });
    const row = accounts.get(j.customer);
    row.count++;
    row.amount += j.balance;
  }
  if (!accounts.size) return "";
  return panel(
    "Payment reminders",
    table(
      "Customer|Unpaid deliveries|Balance|",
      Array.from(accounts.values())
        .sort((a, b) => b.amount - a.amount)
        .map((x) => [
          esc(x.job.customer),
          x.count,
          money(x.amount),
          btn("reminder", "Draft reminder", "message-square", "", x.job.id),
        ]),
    ),
  );
}
function reminder(j) {
  const list =
    j.status === "Delivered"
      ? jobs.filter(
          (x) =>
            x.customer === j.customer && x.balance && x.status === "Delivered",
        )
      : [j];
  const total = money(sum(list, (x) => x.balance));
  const message = [
    "Hello " + j.customer + ",",
    "Our records show an outstanding balance of " +
      total +
      " for the following shipment" +
      (list.length > 1 ? "s" : "") +
      ".",
    ...list.map(
      (x) =>
        "ZR-" +
        x.number +
        " · " +
        x.origin +
        " to " +
        x.destination +
        " · " +
        money(x.balance),
    ),
    "Please share the payment reference if already paid.",
    d.profile.bank,
    "Thank you,\n" + s.name,
  ]
    .filter(Boolean)
    .join("\n");
  popup(
    "Payment reminder",
    "<p>" +
      list.length +
      " shipment(s) · " +
      total +
      '. Review the customer and amounts before sharing. Nothing is sent automatically.</p><textarea id="message" aria-label="Payment reminder">' +
      esc(message) +
      "</textarea>" +
      btn("copyReminder", "Copy message", "copy", "primary"),
  );
}
function recentPicker() {
  return (
    '<label class="recent">Reuse a booking<select id="recent"><option value="">Start fresh or select a recent shipment</option>' +
    [...jobs]
      .sort((a, b) => b.number - a.number)
      .slice(0, 20)
      .map(
        (j) =>
          '<option value="' +
          j.id +
          '">ZR-' +
          j.number +
          " · " +
          esc(j.customer + " · " + j.origin + " → " + j.destination) +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
function reuse(j, inForm = false) {
  if (!inForm) document.querySelector(".dash [data-a=book]").click();
  const form = $("dialog form[data-a=book]");
  const keys = [
    "customer",
    "origin",
    "destination",
    "vehicle",
    "driver",
    "driverPhone",
    "freight",
    "tax",
    "cargo",
  ];
  for (const k of keys) form.elements[k].value = j[k] ?? "";
  const current = d.fleet.find((x) => x.name === j.vehicle);
  if (current) {
    form.elements.driver.value = current.driver;
    form.elements.driverPhone.value = current.driverPhone || "";
  }
  form.elements.due.value = "";
  $("#recent").closest("label").outerHTML =
    '<p class="recent">Copied ZR-' +
    j.number +
    ". Check rates, vehicle and driver, then choose a new delivery date. Payments and trip documents stay on the original.</p>";
  updateQuote();
  form.elements.due.focus();
}
function updateQuote() {
  const f = $("#quote").closest("form").elements;
  const freight = +f.freight.value,
    tax = +f.tax.value;
  const gst = Math.round(freight * (100 + tax)) / 100 - freight;
  $("#quote").textContent =
    freight > 0 && f.tax.value && tax >= 0 && tax <= 100
      ? "GST " + money(gst) + "  ·  Total " + money(freight + gst)
      : "Enter freight and GST to preview the total";
}
document.addEventListener("input", (e) => {
  if (["freight", "tax"].includes(e.target.name) && $("#quote")) updateQuote();
  if (e.target.id !== "search") return;
  const term = e.target.value.trim().toLowerCase(),
    box = $("#matches");
  box.hidden = !term;
  if (!term) return;
  const matched = jobs.filter((j) =>
    [
      "ZR-" + j.number,
      j.origin,
      j.destination,
      j.customer,
      j.vehicle,
      j.driver,
      j.driverPhone,
    ]
      .join(" ")
      .toLowerCase()
      .includes(term),
  );
  box.innerHTML =
    matched
      .slice(0, 5)
      .map((j) =>
        btn(
          "detail",
          "<b>ZR-" +
            j.number +
            "</b><span>" +
            esc(j.customer) +
            "<small>" +
            esc(j.origin) +
            " → " +
            esc(j.destination) +
            "</small></span>",
          "",
          "",
          j.id,
        ),
      )
      .join("") +
    "<p>" +
    matched.length +
    " results · Enter to see all</p>";
});
document.addEventListener("focusin", (e) => {
  if (!e.target.closest(".search") && $("#matches"))
    $("#matches").hidden = true;
});

function allowed(i) {
  return !s || (i === 15 ? s.companies.length > 0 : s.menus.includes(i));
}
function controlAllowed(action, id) {
  if (!s) return true;
  if (action === "nav") return allowed(+id);
  if (
    [
      "book",
      "repeat",
      "detail",
      "allTasks",
      "advance",
      "dispatchCheck",
      "proof",
    ].includes(action)
  )
    return allowed(1);
  if (["pay", "reminder"].includes(action)) return allowed(5);
  if (action === "expense") return allowed(4);
  if (action === "bell") return allowed(6);
  return true;
}
function navigation() {
  const headings = {
    0: "Operations",
    3: "Finance",
    6: "Intelligence",
    9: "Workspace",
  };
  let heading = "";
  let items = "";
  for (const [i, n] of nav.entries()) {
    if (headings[i]) heading = headings[i];
    if (!allowed(i) || i === 15) continue;
    if (heading) {
      items += "<small>" + heading.toUpperCase() + "</small>";
      heading = "";
    }
    items += btn("nav", n, icons[i], page === i ? "active" : "", i);
  }
  return (
    (allowed(15)
      ? btn("nav", "Companies", "building-2", page === 15 ? "active" : "", 15)
      : "") + items
  );
}
function accessPicker(selected = s.menus) {
  return (
    '<fieldset class="accessPicker"><legend>Menu permissions</legend><p>Choose the screens this user can open. Role limits still apply. Some screens share shipment and billing summaries.</p><div>' +
    btn("checkMenus", "Select all", "", "link", "all") +
    btn("checkMenus", "Clear", "", "link", "none") +
    "</div><section>" +
    s.menus
      .map(
        (i) =>
          '<label><input type="checkbox" name="menus" value="' +
          i +
          '" ' +
          (selected.includes(i) ? "checked" : "") +
          ">" +
          nav[i] +
          "</label>",
      )
      .join("") +
    "</section></fieldset>"
  );
}
function companiesPage() {
  const rows = s.companies.map((c) => [
    esc(c.name) + (c.id === s.home ? " · Home" : ""),
    c.id === s.id ? "Current" : "",
    btn("workspace", "Manage team", "users", "", c.id),
  ]);
  return panel(
    "Your companies · " + rows.length,
    table("Company|Workspace|", rows),
    btn("onboard", "Add company", "plus", "primary"),
  );
}
function resetWorkspace() {
  search = filter = queueKey = "";
  resetRanges();
  sideOffset = 0;
  page = 9;
}
async function switchCompany(id) {
  busy = true;
  try {
    await load(id);
    if (s) window.scrollTo(0, 0);
  } catch (e) {
    toast(e.message);
  } finally {
    busy = false;
  }
}

// The "buggy" variant forgets two things: the dialog does not keep focus inside,
// and closing it leaves focus on the page body instead of the button that opened it.
const buggy = new URLSearchParams(location.search).get("variant") === "buggy";
const $ = (selector) => document.querySelector(selector);

const menuButton = $("#menu-button");
const menu = $("#menu");
function setMenu(open) {
  menu.hidden = !open;
  menuButton.setAttribute("aria-expanded", String(open));
  if (open) menu.querySelector("[role=menuitem]").focus();
}
menuButton.addEventListener("click", () => setMenu(menu.hidden));
menu.addEventListener("keydown", (event) => {
  const items = [...menu.querySelectorAll("[role=menuitem]")];
  const index = items.indexOf(document.activeElement);
  if (event.key === "ArrowDown") items[(index + 1) % items.length].focus();
  else if (event.key === "ArrowUp") items[(index - 1 + items.length) % items.length].focus();
  else if (event.key === "Escape") {
    setMenu(false);
    menuButton.focus();
  } else return;
  event.preventDefault();
});

const dialog = $("#dialog");
let opener = null;
function openDialog() {
  opener = document.activeElement;
  dialog.hidden = false;
  $("#backdrop").hidden = false;
  $("#dismiss").focus();
}
function closeDialog() {
  dialog.hidden = true;
  $("#backdrop").hidden = true;
  if (!buggy) opener?.focus();
}
$("#open-dialog").addEventListener("click", openDialog);
$("#confirm").addEventListener("click", closeDialog);
$("#dismiss").addEventListener("click", closeDialog);
dialog.addEventListener("keydown", (event) => {
  if (event.key === "Escape") return closeDialog();
  if (event.key !== "Tab" || buggy) return;
  const focusable = [...dialog.querySelectorAll("button")];
  const first = focusable[0];
  const last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    last.focus();
    event.preventDefault();
  } else if (!event.shiftKey && document.activeElement === last) {
    first.focus();
    event.preventDefault();
  }
});

$("#contact").addEventListener("submit", (event) => {
  event.preventDefault();
  $("#result").textContent = "Mensagem enviada";
});

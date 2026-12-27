import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch, increment, query, where } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyD8GYaXKE0-ZjTv_-Ex23dJET0h_ShlcX0",
  authDomain: "supermarket-f6ad2.firebaseapp.com",
  projectId: "supermarket-f6ad2",
  appId: "1:753698375660:web:5245fe20d22e4ac090a2c9"
});
const auth = getAuth(app), db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
const DOMAIN = "@abuqumair.com";
const $ = (id) => document.getElementById(id);
let products = {}, sales = [], returned = new Set(), cart = {}, isAdmin = false, camera = null, editing = null, lowOnly = false, lastSale = null, stopSales = null;

const today = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const say = (text) => { $("msg").textContent = text; };
const fail = (e) => say("حصل خطأ: " + (e.code || e.message));
function row(text, ...buttons) {
  const div = document.createElement("div"), span = document.createElement("span");
  div.className = "item";
  span.textContent = text;
  div.append(span);
  for (const [label, action] of buttons) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label; b.onclick = action;
    div.append(b);
  }
  return div;
}

$("login").onsubmit = (e) => {
  e.preventDefault();
  const email = $("user").value.trim().toLowerCase() + DOMAIN;
  signInWithEmailAndPassword(auth, email, $("pass").value)
    .catch(() => { $("loginErr").textContent = "الاسم أو كلمة السر غلط، أو النت فاصل."; });
};
$("logout").onclick = () => signOut(auth).then(() => location.reload());

onAuthStateChanged(auth, (user) => {
  $("login").hidden = !!user;
  $("app").hidden = !user;
  if (!user) return;
  isAdmin = user.email === "admin" + DOMAIN;
  document.body.classList.toggle("is-admin", isAdmin);
  $("who").textContent = user.email.split("@")[0];
  show("sell");

  onSnapshot(collection(db, "products"), (snap) => {
    products = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    renderProducts();
  }, fail);
  if (!isAdmin) return;
  $("month").value = today().slice(0, 7);
  loadMonth();
  onSnapshot(collection(db, "returns"), (snap) => {
    returned = new Set(snap.docs.map((d) => d.id));
    renderBills();
  }, fail);
});

function loadMonth() {
  const m = $("month").value || today().slice(0, 7);
  stopSales?.();
  sales = [];
  renderBills();
  stopSales = onSnapshot(query(collection(db, "sales"), where("date", ">=", m + "-01"), where("date", "<=", m + "-31")), (snap) => {
    sales = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at);
    renderBills();
  }, fail);
}
$("month").onchange = loadMonth;

function show(tab) {
  stopCamera();
  for (const s of document.querySelectorAll("section")) s.hidden = s.id !== tab;
  for (const b of document.querySelectorAll("nav button")) b.classList.toggle("active", b.dataset.tab === tab);
}
for (const b of document.querySelectorAll("nav button")) b.onclick = () => show(b.dataset.tab);

function renderProducts() {
  const q = $("search").value.trim().toLowerCase();
  $("results").replaceChildren(...Object.entries(products)
    .filter(([, p]) => q && p.name.toLowerCase().includes(q)).slice(0, 8)
    .map(([code, p]) => row(`${p.name} - ${p.price.toFixed(2)}`, ["+", () => addToCart(code)])));
  const s = $("stockSearch").value.trim().toLowerCase();
  $("stockList").replaceChildren(...Object.entries(products)
    .filter(([code, p]) => (!s || code.includes(s) || p.name.toLowerCase().includes(s)) && (!lowOnly || p.stock <= 5))
    .map(([code, p]) => {
    const buttons = isAdmin ? [["تعديل", () => edit(code)], ["حذف", () => {
      if (confirm("تحذف " + p.name + "؟")) deleteDoc(doc(db, "products", code)).catch(fail);
    }]] : [];
    const r = row(`${p.name} | ${p.price.toFixed(2)} | الكمية: ${p.stock}`, ...buttons);
    if (p.stock <= 5) r.classList.add("low");
    return r;
  }));
}
$("search").oninput = $("stockSearch").oninput = renderProducts;
$("lowOnly").onclick = () => {
  lowOnly = !lowOnly;
  $("lowOnly").classList.toggle("active", lowOnly);
  renderProducts();
};

function addToCart(code, delta = 1) {
  const p = products[code];
  if (!p) return say("المنتج مش مسجل: " + code);
  const qty = (cart[code]?.qty || 0) + delta;
  if (qty > p.stock) return say("المخزون مش كفاية");
  if (qty <= 0) delete cart[code];
  else cart[code] = { code, name: p.name, price: p.price, cost: p.cost ?? null, qty };
  renderCart();
}
const total = () => Object.values(cart).reduce((s, i) => s + i.price * i.qty, 0);
function renderCart() {
  $("cart").replaceChildren(...Object.values(cart).map((i) =>
    row(`${i.name} × ${i.qty} = ${(i.price * i.qty).toFixed(2)}`,
      ["+", () => addToCart(i.code)], ["-", () => addToCart(i.code, -1)])));
  $("total").textContent = total().toFixed(2);
  renderChange();
}
function renderChange() {
  const diff = Number($("paid").value) - total();
  $("change").textContent = !$("paid").value ? "" : diff >= 0 ? "الباقي للزبون: " + diff.toFixed(2) : "لسه ناقص: " + (-diff).toFixed(2);
}
$("paid").oninput = renderChange;
function printSale(s) {
  $("receipt").textContent = ["هايبر أبو قمير", new Date(s.at).toLocaleString("ar-EG"), "------------",
    ...s.items.map((i) => `${i.name} × ${i.qty} = ${(i.price * i.qty).toFixed(2)}`),
    "------------", "الإجمالي: " + s.total.toFixed(2), "شكراً لزيارتكم"].join("\n");
  window.print();
}
$("print").onclick = () => printSale(lastSale);
$("scan").onsubmit = (e) => {
  e.preventDefault();
  addToCart($("code").value.trim());
  $("code").value = "";
};

$("checkout").onclick = () => {
  const items = Object.values(cart);
  if (!items.length) return say("الفاتورة فاضية");
  const batch = writeBatch(db);
  lastSale = { items, total: total(), date: today(), at: Date.now(), seller: auth.currentUser.email };
  batch.set(doc(collection(db, "sales")), lastSale);
  for (const i of items) {
    if (products[i.code]) batch.update(doc(db, "products", i.code), { stock: increment(-i.qty) });
  }
  batch.commit().catch(fail);
  cart = {};
  $("paid").value = "";
  $("print").hidden = false;
  renderCart();
  say(navigator.onLine ? "✅ اتسجلت الفاتورة" : "✅ اتحفظت على الجهاز وهتترفع لما النت يرجع");
};

function edit(code) {
  const p = products[code];
  show("add");
  editing = { code, stock: p.stock };
  $("pCode").readOnly = true;
  $("pCode").value = code;
  $("pName").value = p.name;
  $("pPrice").value = p.price;
  $("pCost").value = p.cost ?? "";
  $("pStock").value = p.stock;
}
$("product").onsubmit = (e) => {
  e.preventDefault();
  const code = $("pCode").value.trim();
  if (!code || code.includes("/")) return say("باركود غير صالح");
  const old = products[code], isEdit = editing?.code === code;
  if (old && !isAdmin) return say("المنتج موجود، التعديل للمدير بس");
  if (old && !isEdit && !confirm(`الباركود ده متسجل باسم "${old.name}". تكتب فوقه؟`)) return;
  const stock = Number($("pStock").value);
  setDoc(doc(db, "products", code), {
    name: $("pName").value.trim(),
    price: Number($("pPrice").value),
    cost: $("pCost").value === "" ? null : Number($("pCost").value),
    stock: isEdit ? increment(stock - editing.stock) : stock
  }, { merge: true }).catch(fail);
  resetProduct();
  say("✅ اتحفظ المنتج");
};
function resetProduct() {
  editing = null;
  $("product").reset();
  $("pCode").readOnly = false;
}
$("cancel").onclick = resetProduct;

function renderBills() {
  const valid = sales.filter((s) => !returned.has(s.id));
  const sum = (list) => list.reduce((a, s) => a + s.total, 0).toFixed(2);
  const todays = valid.filter((s) => s.date === today());
  const lines = valid.flatMap((s) => s.items);
  const profit = lines.some((i) => i.cost === null) ? "ناقص سعر شراء"
    : lines.reduce((a, i) => a + (i.price - i.cost) * i.qty, 0).toFixed(2);
  const sellers = [...new Set(todays.map((s) => s.seller))]
    .map((n) => `${n.split("@")[0]}: ${sum(todays.filter((s) => s.seller === n))}`);
  const qty = {};
  for (const i of lines) qty[i.name] = (qty[i.name] || 0) + i.qty;
  const best = Object.entries(qty).sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([n, q], i) => `الأكثر مبيعاً ${i + 1}: ${n} (${q})`);
  $("summary").replaceChildren(
    ...[`مبيعات اليوم: ${sum(todays)}`, `مبيعات الشهر: ${sum(valid)}`, `ربح الشهر: ${profit}`, ...sellers, ...best].map((t) => row(t)));
  $("billList").replaceChildren(...sales.map((s) => {
    const names = s.items.map((i) => `${i.name}×${i.qty}`).join("، ");
    const text = `${s.date} ${new Date(s.at).toLocaleTimeString("ar-EG")} | ${s.seller.split("@")[0]} | ${s.total.toFixed(2)} | ${names}`;
    return returned.has(s.id) ? row(text + " (مرتجعة)") : row(text, ["طباعة", () => printSale(s)], ["مرتجع", () => giveBack(s)]);
  }));
}
function giveBack(sale) {
  if (!confirm("ترجّع الفاتورة كلها؟")) return;
  const batch = writeBatch(db);
  batch.set(doc(db, "returns", sale.id), { at: Date.now() });
  for (const i of sale.items) {
    if (products[i.code]) batch.update(doc(db, "products", i.code), { stock: increment(i.qty) });
  }
  batch.commit().catch(fail);
}

function stopCamera() {
  if (!camera) return;
  const running = camera;
  camera = null;
  running.stop().then(() => running.clear()).catch(() => {});
}
for (const button of document.querySelectorAll(".cam")) {
  button.onclick = () => {
    if (camera) return stopCamera();
    camera = new Html5Qrcode("camera");
    let last = "", at = 0;
    camera.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 250, height: 140 } }, (text) => {
      if (!camera) return;
      if (button.dataset.target !== "code") {
        stopCamera();
        $("pCode").value = editing ? editing.code : text;
        return;
      }
      const now = Date.now(), same = text === last && now - at < 1500;
      last = text; at = now;
      if (same) return;
      say(products[text] ? "اتمسح: " + products[text].name : "");
      addToCart(text);
      navigator.vibrate?.(80);
    }).catch(() => { camera = null; say("الكاميرا مش راضية تفتح، اسمح بالصلاحية"); });
  };
}

const net = () => { $("net").hidden = navigator.onLine; };
addEventListener("online", net);
addEventListener("offline", net);
net();

let photoTarget = "code";
for (const button of document.querySelectorAll(".pic")) {
  button.onclick = () => {
    stopCamera();
    photoTarget = button.dataset.target;
    $("photo").click();
  };
}
$("photo").onchange = async () => {
  const file = $("photo").files[0];
  if (!file) return;
  say("بقرا الصورة...");
  try {
    const text = await new Html5Qrcode("photoReader").scanFile(file, false);
    if (photoTarget === "code") {
      say(products[text] ? "اتمسح: " + products[text].name : "");
      addToCart(text);
    } else {
      $("pCode").value = editing ? editing.code : text;
      say("اتقرا الباركود: " + text);
    }
  } catch {
    say("مش قادر أقرا باركود من الصورة، جرّب صورة أوضح وقرّب على الباركود");
  }
  $("photo").value = "";
};

$("eye").onclick = () => {
  const hidden = $("pass").type === "password";
  $("pass").type = hidden ? "text" : "password";
  $("eye").textContent = hidden ? "🙈" : "👁️";
  $("eye").setAttribute("aria-label", hidden ? "إخفاء كلمة السر" : "إظهار كلمة السر");
};

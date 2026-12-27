import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch, increment, query, where } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyD8GYaXKE0-ZjTv_-Ex23dJET0h_ShlcX0",
  authDomain: "supermarket-f6ad2.firebaseapp.com",
  projectId: "supermarket-f6ad2",
  appId: "1:753698375660:web:5245fe20d22e4ac090a2c9"
});
const auth = getAuth(app), db = getFirestore(app);
const DOMAIN = "@abuqumair.com";
const $ = (id) => document.getElementById(id);
let products = {}, sales = [], returned = new Set(), cart = {}, isAdmin = false, camera = null;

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
  onSnapshot(query(collection(db, "sales"), where("date", ">=", today().slice(0, 7) + "-01")), (snap) => {
    sales = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at);
    renderBills();
  }, fail);
  onSnapshot(collection(db, "returns"), (snap) => {
    returned = new Set(snap.docs.map((d) => d.id));
    renderBills();
  }, fail);
});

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
  $("stockList").replaceChildren(...Object.entries(products).map(([code, p]) => {
    const buttons = isAdmin ? [["تعديل", () => edit(code)], ["حذف", () => {
      if (confirm("تحذف " + p.name + "؟")) deleteDoc(doc(db, "products", code)).catch(fail);
    }]] : [];
    const r = row(`${p.name} | ${p.price.toFixed(2)} | الكمية: ${p.stock}`, ...buttons);
    if (p.stock <= 5) r.classList.add("low");
    return r;
  }));
}
$("search").oninput = renderProducts;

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
}
$("scan").onsubmit = (e) => {
  e.preventDefault();
  addToCart($("code").value.trim());
  $("code").value = "";
};

$("checkout").onclick = () => {
  const items = Object.values(cart);
  if (!items.length) return say("الفاتورة فاضية");
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "sales")), {
    items, total: total(), date: today(), at: Date.now(), seller: auth.currentUser.email
  });
  for (const i of items) {
    if (products[i.code]) batch.update(doc(db, "products", i.code), { stock: increment(-i.qty) });
  }
  batch.commit().catch(fail);
  cart = {};
  renderCart();
  say("✅ اتسجلت الفاتورة");
};

function edit(code) {
  const p = products[code];
  show("add");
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
  if (products[code] && !isAdmin) return say("المنتج موجود، التعديل للمدير بس");
  setDoc(doc(db, "products", code), {
    name: $("pName").value.trim(),
    price: Number($("pPrice").value),
    cost: $("pCost").value === "" ? null : Number($("pCost").value),
    stock: Number($("pStock").value)
  }).then(() => { $("product").reset(); say("✅ اتحفظ المنتج"); }).catch(fail);
};

function renderBills() {
  const valid = sales.filter((s) => !returned.has(s.id));
  const sum = (list) => list.reduce((a, s) => a + s.total, 0).toFixed(2);
  const todays = valid.filter((s) => s.date === today());
  const lines = valid.flatMap((s) => s.items);
  const profit = lines.some((i) => i.cost === null) ? "ناقص سعر شراء"
    : lines.reduce((a, i) => a + (i.price - i.cost) * i.qty, 0).toFixed(2);
  const sellers = [...new Set(todays.map((s) => s.seller))]
    .map((n) => `${n.split("@")[0]}: ${sum(todays.filter((s) => s.seller === n))}`);
  $("summary").replaceChildren(
    ...[`مبيعات اليوم: ${sum(todays)}`, `مبيعات الشهر: ${sum(valid)}`, `ربح الشهر: ${profit}`, ...sellers].map((t) => row(t)));
  $("billList").replaceChildren(...sales.map((s) => {
    const names = s.items.map((i) => `${i.name}×${i.qty}`).join("، ");
    const text = `${s.date} ${new Date(s.at).toLocaleTimeString("ar-EG")} | ${s.seller.split("@")[0]} | ${s.total.toFixed(2)} | ${names}`;
    return returned.has(s.id) ? row(text + " (مرتجعة)") : row(text, ["مرتجع", () => giveBack(s)]);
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
    camera.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 250, height: 140 } }, (text) => {
      if (!camera) return;
      stopCamera();
      if (button.dataset.target === "code") addToCart(text);
      else $("pCode").value = text;
    }).catch(() => { camera = null; say("الكاميرا مش راضية تفتح، اسمح بالصلاحية"); });
  };
}

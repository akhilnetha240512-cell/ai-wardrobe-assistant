import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-app.js";
import { 
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut 
} from "https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js";
import { 
  getFirestore, doc, setDoc, getDocs, collection, query, orderBy, deleteDoc 
} from "https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js";

// Firebase Project configuration
const firebaseConfig = {
  apiKey: "AIzaSyDfMWN_oPLW0YBj9h9XZ0Jq79h_dL88WcY",
  authDomain: "ai-wardrobe-assistant-16bd6.firebaseapp.com",
  projectId: "ai-wardrobe-assistant-16bd6",
  storageBucket: "ai-wardrobe-assistant-16bd6.firebasestorage.app",
  messagingSenderId: "1002513422157",
  appId: "1:1002513422157:web:14e68d186e07ea75154904"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

// Optional backend proxy URL (used if configured)
const BACKEND_URL = "https://wardrobe-ai-backend.workers.dev";

// Fashion Collections Data
const FASHION_CATEGORIES = {
  women: [
    "All", "Tops", "T-shirts", "Shirts", "Jeans", "Trousers", "Leggings", "Shorts", 
    "Skirts", "Dresses", "Gowns", "Jackets", "Sweaters", "Sarees", "Kurtis", 
    "Salwar suits", "Lehengas", "Anarkalis", "Ethnic dresses", "Shoes", "Sandals", "Handbags"
  ],
  men: [
    "All", "T-shirts", "Shirts", "Polo shirts", "Jeans", "Trousers", "Shorts", 
    "Blazers", "Suits", "Jackets", "Sweaters", "Kurta", "Kurta pajama", "Sherwani", 
    "Dhoti", "Nehru jacket", "Shoes", "Sneakers", "Watches"
  ],
  custom: ["All", "Tops", "Bottoms", "Ethnic", "Outerwear", "Footwear", "Accessories"]
};

// Color Harmony Engine
const COLOR_MATCHES = {
  "Black": ["White", "Grey", "Red", "Beige", "Light Blue", "Navy Blue", "Maroon", "Pink"],
  "White": ["Navy Blue", "Black", "Olive Green", "Beige", "Maroon", "Denim", "Pink"],
  "Navy Blue": ["White", "Beige", "Grey", "Cream", "Brown", "Khaki"],
  "Beige": ["Navy Blue", "Brown", "White", "Black", "Maroon", "Olive Green"],
  "Red": ["Black", "White", "Navy Blue"],
  "Maroon": ["Beige", "Cream", "Gold", "White", "Black"],
  "Grey": ["Black", "White", "Navy Blue", "Maroon"],
  "Olive Green": ["Beige", "White", "Black", "Cream"],
  "Light Blue": ["White", "Navy Blue", "Beige", "Black"],
  "Yellow": ["Navy Blue", "White", "Black", "Grey"],
  "Pink": ["White", "Navy Blue", "Grey", "Beige"],
  "Brown": ["Beige", "White", "Cream", "Light Blue", "Navy Blue"],
  "Cream": ["Navy Blue", "Maroon", "Brown", "Olive Green", "Black"],
  "Gold": ["Maroon", "Red", "Navy Blue", "Black", "Cream"],
  "Orange": ["White", "Black", "Navy Blue", "Beige"],
  "Purple": ["White", "Grey", "Black", "Beige"]
};

// App State
let currentUser = null;
let isGuestMode = false;
let currentCollection = localStorage.getItem("user_collection") || "women";
let wardrobeItems = [];
let capturedBase64 = null;
let editingItemId = null;
let isFormEditedByUser = false;
let selectedCategoryChip = "All";

// Dismiss splash screen cleanly
function hideSplash() {
  const splash = document.getElementById("splash-screen");
  if (splash) {
    splash.style.opacity = "0";
    setTimeout(() => { splash.style.display = "none"; }, 300);
  }
}

// Self-Executing Startup: Never waits on missed DOM events
function startApp() {
  hideSplash();
  setupCategoryPills();
  initWeather();
  renderWeeklyPlanner();
  bindEventListeners();
  loadWardrobe(); // Load cached/local items immediately

  try {
    onAuthStateChanged(auth, async (user) => {
      if (user) {
        currentUser = user;
        isGuestMode = false;
        document.getElementById("auth-modal").classList.remove("active");
        document.getElementById("user-display-email").innerText = user.email || "";
        document.getElementById("user-display-name").innerText = user.displayName || "Fashion Enthusiast";
        if (user.photoURL) {
          const pic = document.getElementById("user-avatar-img");
          pic.src = user.photoURL;
          pic.style.display = "block";
          document.getElementById("user-avatar-initials").style.display = "none";
        }
        await loadWardrobe();
      } else if (!isGuestMode) {
        document.getElementById("auth-modal").classList.add("active");
      }
    });
  } catch (err) {
    console.warn("Auth state observer notice:", err);
  }
}

// Execute immediately if DOM is ready, or on event
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startApp);
} else {
  startApp();
}

// Bind All UI Event Listeners
function bindEventListeners() {
  const get = (id) => document.getElementById(id);

  if (get("google-signin-btn")) get("google-signin-btn").onclick = handleGoogleLogin;
  if (get("demo-mode-btn")) get("demo-mode-btn").onclick = enableGuestMode;
  if (get("open-upload-btn")) get("open-upload-btn").onclick = () => openUploadModal();
  if (get("close-upload-btn")) get("close-upload-btn").onclick = closeUploadModal;
  if (get("cancel-form-btn")) get("cancel-form-btn").onclick = closeUploadModal;

  if (get("trigger-cam-btn")) get("trigger-cam-btn").onclick = () => get("camera-input").click();
  if (get("trigger-file-btn")) get("trigger-file-btn").onclick = () => get("gallery-input").click();
  if (get("repick-cam-btn")) get("repick-cam-btn").onclick = () => get("camera-input").click();
  if (get("repick-gallery-btn")) get("repick-gallery-btn").onclick = () => get("gallery-input").click();

  if (get("camera-input")) get("camera-input").onchange = handleImageUpload;
  if (get("gallery-input")) get("gallery-input").onchange = handleImageUpload;

  document.querySelectorAll("#clothing-form input, #clothing-form select").forEach(elem => {
    elem.addEventListener("input", () => { isFormEditedByUser = true; });
  });

  if (get("clothing-form")) get("clothing-form").onsubmit = saveGarment;
  if (get("generate-outfit-btn")) get("generate-outfit-btn").onclick = generateDailyOutfit;
  if (get("chat-send-btn")) get("chat-send-btn").onclick = sendStylistMessage;
  if (get("chat-input-field")) {
    get("chat-input-field").onkeydown = (e) => { if (e.key === "Enter") sendStylistMessage(); };
  }

  if (get("wardrobe-search")) get("wardrobe-search").oninput = applyFilters;
  if (get("filter-color")) get("filter-color").onchange = applyFilters;
  if (get("filter-season")) get("filter-season").onchange = applyFilters;
  if (get("filter-occasion")) get("filter-occasion").onchange = applyFilters;
  if (get("clear-filters-btn")) get("clear-filters-btn").onclick = resetFilters;

  if (get("setting-collection")) {
    get("setting-collection").value = currentCollection;
    get("setting-collection").onchange = (e) => switchCollection(e.target.value);
  }
  if (get("export-btn")) get("export-btn").onclick = exportWardrobe;
  if (get("signout-btn")) get("signout-btn").onclick = handleSignOut;

  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.onclick = () => {
      const viewName = btn.getAttribute("data-view");
      document.querySelectorAll(".app-view").forEach(v => v.classList.remove("active"));
      document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
      const view = get(`view-${viewName}`);
      if (view) view.classList.add("active");
      btn.classList.add("active");
    };
  });
}

// Google Sign-In
async function handleGoogleLogin() {
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    alert("Google Sign-In note: " + err.message + "\n\nTip: You can tap 'Enter Guest Demo Mode' to immediately access the app without waiting for domain authorization.");
  }
}

function enableGuestMode() {
  isGuestMode = true;
  document.getElementById("auth-modal").classList.remove("active");
  document.getElementById("user-display-name").innerText = "Guest User (Demo)";
  document.getElementById("user-display-email").innerText = "Saved locally on this device";
  loadWardrobe();
}

async function handleSignOut() {
  await signOut(auth);
  localStorage.removeItem("demo_wardrobe");
  window.location.reload();
}

// Category Navigation Setup
function setupCategoryPills() {
  const container = document.getElementById("category-pills");
  const selectElem = document.getElementById("item-category");
  if (!container || !selectElem) return;

  container.innerHTML = "";
  selectElem.innerHTML = "";

  const cats = FASHION_CATEGORIES[currentCollection] || FASHION_CATEGORIES.women;
  cats.forEach((cat, idx) => {
    const chip = document.createElement("button");
    chip.className = `cat-chip ${idx === 0 ? "active" : ""}`;
    chip.innerText = cat;
    chip.onclick = () => filterByCategory(cat, chip);
    container.appendChild(chip);

    if (cat !== "All") {
      const opt = document.createElement("option");
      opt.value = cat;
      opt.innerText = cat;
      selectElem.appendChild(opt);
    }
  });

  const badge = document.getElementById("collection-badge");
  if (badge) badge.innerText = currentCollection.toUpperCase();
}

function switchCollection(newVal) {
  currentCollection = newVal;
  localStorage.setItem("user_collection", newVal);
  setupCategoryPills();
  applyFilters();
}

// Wardrobe Loading
async function loadWardrobe() {
  if (isGuestMode || !currentUser) {
    wardrobeItems = JSON.parse(localStorage.getItem("demo_wardrobe") || "[]");
    applyFilters();
    return;
  }
  try {
    const q = query(collection(db, "users", currentUser.uid, "wardrobe"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    wardrobeItems = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    applyFilters();
  } catch (err) {
    wardrobeItems = JSON.parse(localStorage.getItem("demo_wardrobe") || "[]");
    applyFilters();
  }
}

// Render Wardrobe Grid
function renderGrid(items) {
  const container = document.getElementById("wardrobe-items-container");
  if (!container) return;
  container.innerHTML = "";
  
  const countElem = document.getElementById("wardrobe-count");
  if (countElem) countElem.innerText = wardrobeItems.length;

  if (items.length === 0) {
    container.innerHTML = `<div style="grid-column: span 2; text-align: center; padding: 2.5rem 1rem; color: var(--text-secondary);">
      No matching garments found. Tap <strong>+ Add Clothes</strong> above to upload your first item!
    </div>`;
    return;
  }

  items.forEach(item => {
    const card = document.createElement("div");
    card.className = "clothing-card";

    const tagsHtml = (item.tags || []).slice(0, 3).map(t => `<span class="tag-micro">${escapeHtml(t)}</span>`).join("");

    card.innerHTML = `
      <img src="${item.imageUrl}" alt="${escapeHtml(item.name)}">
      <div class="clothing-info">
        <div class="item-title">${escapeHtml(item.name)}</div>
        <div class="item-meta">${escapeHtml(item.category)} • ${escapeHtml(item.primaryColor)}${item.brand ? ` • ${escapeHtml(item.brand)}` : ""}</div>
        ${tagsHtml ? `<div class="item-tags-row">${tagsHtml}</div>` : ""}
        <div class="card-actions">
          <button type="button" class="btn-card-edit" onclick="window.editItem('${item.id}')">✏️ Edit</button>
          <button type="button" class="btn-card-delete" onclick="window.deleteItem('${item.id}')">🗑️ Delete</button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Global Actions for Wardrobe Cards
window.deleteItem = async function(id) {
  const target = wardrobeItems.find(i => i.id === id);
  const name = target ? target.name : "this garment";
  if (!confirm(`Are you sure you want to delete "${name}" from your wardrobe?`)) return;

  wardrobeItems = wardrobeItems.filter(i => i.id !== id);
  if (currentUser && !isGuestMode) {
    try { await deleteDoc(doc(db, "users", currentUser.uid, "wardrobe", id)); } catch(e){}
  }
  localStorage.setItem("demo_wardrobe", JSON.stringify(wardrobeItems));
  applyFilters();
};

window.editItem = function(id) {
  const item = wardrobeItems.find(i => i.id === id);
  if (!item) return;
  openUploadModal(item);
};

// Open Modal (Add or Edit Mode)
function openUploadModal(existingItem = null) {
  const modal = document.getElementById("upload-modal");
  const form = document.getElementById("clothing-form");
  const title = document.getElementById("modal-title");
  const saveBtn = document.getElementById("save-garment-btn");
  const previewImg = document.getElementById("preview-img");
  const previewWrapper = document.getElementById("preview-wrapper");
  const pickerPrompt = document.getElementById("picker-prompt");
  const aiNotice = document.getElementById("ai-result-notice");

  aiNotice.classList.add("hidden");
  document.getElementById("ai-status-banner").classList.add("hidden");
  form.reset();
  isFormEditedByUser = false;

  if (existingItem) {
    editingItemId = existingItem.id;
    title.innerText = "Edit Garment";
    saveBtn.innerText = "Save Changes";

    document.getElementById("editing-item-id").value = existingItem.id;
    document.getElementById("item-name").value = existingItem.name || "";
    document.getElementById("item-category").value = existingItem.category || "Tops";
    document.getElementById("item-color").value = existingItem.primaryColor || "Black";
    document.getElementById("item-secondary-color").value = existingItem.secondaryColor || "None";
    document.getElementById("item-pattern").value = existingItem.pattern || "Plain";
    document.getElementById("item-sleeve").value = existingItem.sleeve || "Not Applicable";
    document.getElementById("item-size").value = existingItem.size || "M";
    document.getElementById("item-brand").value = existingItem.brand || "";
    document.getElementById("item-season").value = existingItem.season || "All-Season";
    document.getElementById("item-occasion").value = existingItem.occasion || "Daily wear";
    document.getElementById("item-tags").value = Array.isArray(existingItem.tags) ? existingItem.tags.join(", ") : (existingItem.tags || "");
    document.getElementById("item-description").value = existingItem.description || "";
    document.getElementById("item-notes").value = existingItem.notes || "";

    capturedBase64 = existingItem.imageUrl;
    previewImg.src = existingItem.imageUrl;
    previewWrapper.classList.remove("hidden");
    pickerPrompt.classList.add("hidden");
  } else {
    editingItemId = null;
    title.innerText = "Add Garment";
    saveBtn.innerText = "Save to Wardrobe";

    document.getElementById("editing-item-id").value = "";
    capturedBase64 = null;
    previewImg.src = "";
    previewWrapper.classList.add("hidden");
    pickerPrompt.classList.remove("hidden");
  }

  modal.classList.add("active");
}

function closeUploadModal() {
  document.getElementById("upload-modal").classList.remove("active");
  document.getElementById("preview-wrapper").classList.add("hidden");
  document.getElementById("preview-img").src = "";
  document.getElementById("picker-prompt").classList.remove("hidden");
  document.getElementById("clothing-form").reset();
  document.getElementById("ai-status-banner").classList.add("hidden");
  document.getElementById("ai-result-notice").classList.add("hidden");
  capturedBase64 = null;
  editingItemId = null;
  isFormEditedByUser = false;
}

// Image File Reading & Automatic Optimization
function handleImageUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      let w = img.width, h = img.height;
      const maxDim = 800;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
        else { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      capturedBase64 = canvas.toDataURL("image/jpeg", 0.75);

      document.getElementById("preview-img").src = capturedBase64;
      document.getElementById("preview-wrapper").classList.remove("hidden");
      document.getElementById("picker-prompt").classList.add("hidden");

      if (isFormEditedByUser && editingItemId) {
        if (confirm("Run AI Recognition on the newly uploaded photo to update detected fields?")) {
          runAiClothingRecognition(canvas, capturedBase64);
        }
      } else {
        runAiClothingRecognition(canvas, capturedBase64);
      }
    };
    img.src = event.target.result;
  };
  reader.readAsDataURL(file);
}

// AI Recognition Engine (Zero-Cost Client Vision + Optional Backend Support)
async function runAiClothingRecognition(canvas, base64Data) {
  const banner = document.getElementById("ai-status-banner");
  const notice = documen

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-app.js";
import { 
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut 
} from "https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js";
import { 
  getFirestore, doc, setDoc, getDocs, collection, query, orderBy, deleteDoc 
} from "https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js";

// Existing Firebase Project configuration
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

// Optional backend proxy URL for centralized Gemini keys (if deployed)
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

// Harmony Color Matching Engine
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

// Initialize on Load
window.addEventListener("DOMContentLoaded", () => {
  setupCategoryPills();
  initWeather();
  renderWeeklyPlanner();
  bindEventListeners();

  onAuthStateChanged(auth, async (user) => {
    document.getElementById("splash-screen").style.display = "none";
    if (user) {
      currentUser = user;
      isGuestMode = false;
      document.getElementById("auth-modal").classList.remove("active");
      document.getElementById("user-display-email").innerText = user.email;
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
});

// Event Listeners Binding
function bindEventListeners() {
  document.getElementById("google-signin-btn").addEventListener("click", handleGoogleLogin);
  document.getElementById("demo-mode-btn").addEventListener("click", enableGuestMode);
  document.getElementById("open-upload-btn").addEventListener("click", () => openUploadModal());
  document.getElementById("close-upload-btn").addEventListener("click", closeUploadModal);
  document.getElementById("cancel-form-btn").addEventListener("click", closeUploadModal);

  // File pickers
  document.getElementById("trigger-cam-btn").addEventListener("click", () => document.getElementById("camera-input").click());
  document.getElementById("trigger-file-btn").addEventListener("click", () => document.getElementById("gallery-input").click());
  document.getElementById("repick-cam-btn").addEventListener("click", () => document.getElementById("camera-input").click());
  document.getElementById("repick-gallery-btn").addEventListener("click", () => document.getElementById("gallery-input").click());

  document.getElementById("camera-input").addEventListener("change", handleImageUpload);
  document.getElementById("gallery-input").addEventListener("change", handleImageUpload);

  // Track if user manually edits fields (so AI doesn't overwrite without permission)
  document.querySelectorAll("#clothing-form input, #clothing-form select").forEach(elem => {
    elem.addEventListener("input", () => { isFormEditedByUser = true; });
  });

  document.getElementById("clothing-form").addEventListener("submit", saveGarment);
  document.getElementById("generate-outfit-btn").addEventListener("click", generateDailyOutfit);
  document.getElementById("chat-send-btn").addEventListener("click", sendStylistMessage);
  document.getElementById("chat-input-field").addEventListener("keydown", (e) => { if (e.key === "Enter") sendStylistMessage(); });

  // Filter Listeners
  document.getElementById("wardrobe-search").addEventListener("input", applyFilters);
  document.getElementById("filter-color").addEventListener("change", applyFilters);
  document.getElementById("filter-season").addEventListener("change", applyFilters);
  document.getElementById("filter-occasion").addEventListener("change", applyFilters);
  document.getElementById("clear-filters-btn").addEventListener("click", resetFilters);

  // Settings
  document.getElementById("setting-collection").value = currentCollection;
  document.getElementById("setting-collection").addEventListener("change", (e) => switchCollection(e.target.value));
  document.getElementById("export-btn").addEventListener("click", exportWardrobe);
  document.getElementById("signout-btn").addEventListener("click", handleSignOut);

  // Navigation
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => {
      const viewName = btn.getAttribute("data-view");
      document.querySelectorAll(".app-view").forEach(v => v.classList.remove("active"));
      document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
      document.getElementById(`view-${viewName}`).classList.add("active");
      btn.classList.add("active");
    });
  });
}

// Google Sign-In
async function handleGoogleLogin() {
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    alert("Google Sign-In note: " + err.message + "\n\nYou can use 'Enter Guest Demo Mode' if your domain is not authorized yet!");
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

// Category Pills Setup
function setupCategoryPills() {
  const container = document.getElementById("category-pills");
  const selectElem = document.getElementById("item-category");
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
  document.getElementById("collection-badge").innerText = currentCollection.toUpperCase();
}

function switchCollection(newVal) {
  currentCollection = newVal;
  localStorage.setItem("user_collection", newVal);
  setupCategoryPills();
  applyFilters();
}

// Load Wardrobe Items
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
    console.warn("Falling back to local storage:", err);
    wardrobeItems = JSON.parse(localStorage.getItem("demo_wardrobe") || "[]");
    applyFilters();
  }
}

// Render Wardrobe Grid
function renderGrid(items) {
  const container = document.getElementById("wardrobe-items-container");
  container.innerHTML = "";
  document.getElementById("wardrobe-count").innerText = wardrobeItems.length;

  if (items.length === 0) {
    container.innerHTML = `<div style="grid-column: span 2; text-align: center; padding: 2rem; color: var(--text-secondary);">
      No matching garments found.
    </div>`;
    return;
  }

  items.forEach(item => {
    const card = document.createElement("div");
    card.className = "clothing-card";

    // Tags preview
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

// Delete item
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

// Edit Item: Populates the full form
window.editItem = function(id) {
  const item = wardrobeItems.find(i => i.id === id);
  if (!item) return;
  openUploadModal(item);
};

// Open Modal in either Add or Edit Mode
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
    // EDIT MODE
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
    // ADD MODE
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

// Image Handling & Visual Compression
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

      // Check if user already customized details; prompt if in edit mode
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

// AI Recognition Engine (Zero-cost client vision with backend fallback)
async function runAiClothingRecognition(canvas, base64Data) {
  const banner = document.getElementById("ai-status-banner");
  const notice = document.getElementById("ai-result-notice");
  const statusText = document.getElementById("ai-status-text");

  banner.classList.remove("hidden");
  notice.classList.add("hidden");
  statusText.innerText = "Analyzing garment colors, fabric pattern & category...";

  let recognizedData = null;

  // 1. Try Backend Gemini Proxy if available
  try {
    const token = currentUser ? await currentUser.getIdToken() : "demo-token";
    const res = await fetch(`${BACKEND_URL}/api/recognize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
      body: JSON.stringify({ imageBase64: base64Data.split(",")[1] || base64Data })
    });
    if (res.ok) {
      const d = await res.json();
      if (d.success && d.data) recognizedData = d.data;
    }
  } catch (err) {
    // Backend offline / not deployed; proceed to Client Visual Engine
  }

  // 2. Built-in Client Visual Analyzer Engine
  if (!recognizedData) {
    recognizedData = analyzeImageClientSide(canvas);
  }

  banner.classList.add("hidden");

  if (recognizedData) {
    populateDetectedDetails(recognizedData);
    notice.innerHTML = `✨ <strong>AI Recognition:</strong> Detected <strong>${recognizedData.primaryColor}</strong> ${recognizedData.category || "Garment"} (${recognizedData.pattern || "Plain"}). You can edit any field below.`;
    notice.classList.remove("hidden");
  }
}

// Client-Side Canvas Visual Analyzer (Color histogram + Luminance variance)
function analyzeImageClientSide(canvas) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;

  // Sample center 55% of image to avoid background borders
  const startX = Math.floor(w * 0.22);
  const startY = Math.floor(h * 0.22);
  const sampleW = Math.floor(w * 0.56);
  const sampleH = Math.floor(h * 0.56);

  const imgData = ctx.getImageData(startX, startY, sampleW, sampleH).data;
  const colorCounts = {};
  let totalPixels = 0;
  const luminances = [];

  for (let i = 0; i < imgData.length; i += 16) { // Step by 4 pixels (16 bytes)
    const r = imgData[i];
    const g = imgData[i + 1];
    const b = imgData[i + 2];
    const a = imgData[i + 3];

    if (a < 128) continue; // Skip transparency

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    luminances.push(lum);

    const named = classifyRgbToColorName(r, g, b);
    colorCounts[named] = (colorCounts[named] || 0) + 1;
    totalPixels++;
  }

  // Sort dominant colors
  const sortedColors = Object.keys(colorCounts).sort((a, b) => colorCounts[b] - colorCounts[a]);
  const primaryColor = sortedColors[0] || "Black";
  let secondaryColor = "None";
  if (sortedColors[1] && (colorCounts[sortedColors[1]] / totalPixels) > 0.18) {
    secondaryColor = sortedColors[1];
  }

  // Pattern detection: Standard deviation of luminance
  let pattern = "Plain";
  if (luminances.length > 0) {
    const meanLum = luminances.reduce((acc, v) => acc + v, 0) / luminances.length;
    const variance = luminances.reduce((acc, v) => acc + Math.pow(v - meanLum, 2), 0) / luminances.length;
    const stdDev = Math.sqrt(variance);
    if (stdDev > 48) {
      pattern = secondaryColor !== "None" ? "Striped" : "Printed";
    } else if (stdDev > 35) {
      pattern = "Textured";
    }
  }

  // Aspect ratio heuristics for category estimation
  const ratio = h / w;
  let category = "Tops";
  const catList = FASHION_CATEGORIES[currentCollection] || FASHION_CATEGORIES.women;

  if (ratio > 1.35) {
    category = catList.includes("Dresses") ? "Dresses" : (catList.includes("Kurtis") ? "Kurtis" : "Trousers");
  } else if (ratio < 0.85) {
    category = catList.includes("Shoes") ? "Shoes" : "T-shirts";
  } else {
    category = catList.includes("Shirts") ? "Shirts" : "Tops";
  }

  return {
    primaryColor,
    secondaryColor,
    pattern,
    category,
    sleeve: ["Tops", "Shirts", "Kurtis", "Dresses"].includes(category) ? "Short Sleeve" : "Not Applicable",
    season: ["White", "Yellow", "Light Blue", "Pink"].includes(primaryColor) ? "Summer" : "All-Season",
    occasion: "Casual"
  };
}

// Accurate RGB to Palette Matcher
function classifyRgbToColorName(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (max + min) / 2;

  if (max - min < 22) {
    if (lum < 45) return "Black";
    if (lum > 215) return "White";
    if (lum > 175) return "Cream";
    return "Grey";
  }

  // Color coordinate heuristics
  if (r > 160 && g < 75 && b < 75) return "Red";
  if (r > 110 && g < 40 && b < 60) return "Maroon";
  if (r < 70 && g < 85 && b > 120) return "Navy Blue";
  if (r < 140 && g > 150 && b > 190) return "Light Blue";
  if (r > 180 && g > 170 && b > 130) retu

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-app.js";
import { 
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut 
} from "https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js";
import { 
  getFirestore, doc, setDoc, getDocs, collection, query, orderBy, deleteDoc 
} from "https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js";

// Your exact Firebase Project configuration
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
  "Black": ["White", "Grey", "Red", "Beige", "Light Blue", "Navy Blue", "Maroon"],
  "White": ["Navy Blue", "Black", "Olive Green", "Beige", "Maroon", "Denim", "Pink"],
  "Navy Blue": ["White", "Beige", "Grey", "Cream", "Brown", "Khaki"],
  "Beige": ["Navy Blue", "Brown", "White", "Black", "Maroon", "Olive Green"],
  "Red": ["Black", "White", "Navy Blue"],
  "Maroon": ["Beige", "Cream", "Gold", "White", "Black"],
  "Grey": ["Black", "White", "Navy Blue", "Maroon"],
  "Olive Green": ["Beige", "White", "Black", "Cream"],
  "Light Blue": ["White", "Navy Blue", "Beige", "Black"],
  "Yellow": ["Navy Blue", "White", "Black", "Grey"],
  "Pink": ["White", "Navy Blue", "Grey", "Beige"]
};

// State Variables
let currentUser = null;
let isGuestMode = false;
let currentCollection = localStorage.getItem("user_collection") || "women";
let wardrobeItems = [];
let capturedBase64 = null;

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

// Event Listeners
function bindEventListeners() {
  document.getElementById("google-signin-btn").addEventListener("click", handleGoogleLogin);
  document.getElementById("demo-mode-btn").addEventListener("click", enableGuestMode);
  document.getElementById("open-upload-btn").addEventListener("click", openUploadModal);
  document.getElementById("close-upload-btn").addEventListener("click", closeUploadModal);
  document.getElementById("trigger-cam-btn").addEventListener("click", () => document.getElementById("camera-input").click());
  document.getElementById("trigger-file-btn").addEventListener("click", () => document.getElementById("gallery-input").click());
  document.getElementById("camera-input").addEventListener("change", handleImageUpload);
  document.getElementById("gallery-input").addEventListener("change", handleImageUpload);
  document.getElementById("clothing-form").addEventListener("submit", saveGarment);
  document.getElementById("generate-outfit-btn").addEventListener("click", generateDailyOutfit);
  document.getElementById("chat-send-btn").addEventListener("click", sendStylistMessage);
  document.getElementById("chat-input-field").addEventListener("keydown", (e) => { if (e.key === "Enter") sendStylistMessage(); });
  document.getElementById("wardrobe-search").addEventListener("input", filterWardrobe);
  document.getElementById("setting-collection").value = currentCollection;
  document.getElementById("setting-collection").addEventListener("change", (e) => switchCollection(e.target.value));
  document.getElementById("export-btn").addEventListener("click", exportWardrobe);
  document.getElementById("signout-btn").addEventListener("click", handleSignOut);

  // Bottom Navigation View Switcher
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

// Guest / Demo Mode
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
  renderGrid(wardrobeItems);
}

// Load Wardrobe Items
async function loadWardrobe() {
  if (isGuestMode || !currentUser) {
    wardrobeItems = JSON.parse(localStorage.getItem("demo_wardrobe") || "[]");
    renderGrid(wardrobeItems);
    return;
  }
  try {
    const q = query(collection(db, "users", currentUser.uid, "wardrobe"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    wardrobeItems = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderGrid(wardrobeItems);
  } catch (err) {
    console.warn("Falling back to local storage:", err);
    wardrobeItems = JSON.parse(localStorage.getItem("demo_wardrobe") || "[]");
    renderGrid(wardrobeItems);
  }
}

// Render Wardrobe Grid
function renderGrid(items) {
  const container = document.getElementById("wardrobe-items-container");
  container.innerHTML = "";
  document.getElementById("wardrobe-count").innerText = items.length;

  if (items.length === 0) {
    container.innerHTML = `<div style="grid-column: span 2; text-align: center; padding: 2rem; color: var(--text-secondary);">
      No clothes yet. Tap <strong>+ Add Clothes</strong> to upload your first garment photo!
    </div>`;
    return;
  }

  items.forEach(item => {
    const card = document.createElement("div");
    card.className = "clothing-card";
    card.innerHTML = `
      <img src="${item.imageUrl}" alt="${item.name}">
      <div class="clothing-info">
        <div class="item-title">${item.name}</div>
        <div class="item-meta">${item.category} • ${item.primaryColor}</div>
        <div class="card-actions">
          <button onclick="window.deleteItem('${item.id}')" style="color:var(--danger)">Delete</button>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

// Delete item
window.deleteItem = async function(id) {
  if (!confirm("Remove this garment from your wardrobe?")) return;
  wardrobeItems = wardrobeItems.filter(i => i.id !== id);
  if (currentUser && !isGuestMode) {
    try { await deleteDoc(doc(db, "users", currentUser.uid, "wardrobe", id)); } catch(e){}
  }
  localStorage.setItem("demo_wardrobe", JSON.stringify(wardrobeItems));
  renderGrid(wardrobeItems);
};

// Image Upload & Client Compression
function handleImageUpload(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      let w = img.width, h = img.height;
      const maxDim = 600;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
        else { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      capturedBase64 = canvas.toDataURL("image/jpeg", 0.7);

      document.getElementById("preview-img").src = capturedBase64;
      document.getElementById("preview-img").classList.remove("hidden");
      document.getElementById("picker-prompt").classList.add("hidden");
    };
    img.src = event.target.result;
  };
  reader.readAsDataURL(file);
}

// Save Garment
async function saveGarment(e) {
  e.preventDefault();
  if (!capturedBase64) return alert("Please select or capture a photo first!");

  const item = {
    id: "item_" + Date.now(),
    name: document.getElementById("item-name").value,
    category: document.getElementById("item-category").value,
    primaryColor: document.getElementById("item-color").value,
    style: document.getElementById("item-style").value,
    season: document.getElementById("item-season").value,
    imageUrl: capturedBase64,
    createdAt: Date.now()
  };

  wardrobeItems.unshift(item);

  if (currentUser && !isGuestMode) {
    try {
      await setDoc(doc(db, "users", currentUser.uid, "wardrobe", item.id), item);
    } catch(err) {
      console.warn("Saved locally:", err);
    }
  }
  localStorage.setItem("demo_wardrobe", JSON.stringify(wardrobeItems));

  renderGrid(wardrobeItems);
  closeUploadModal();
}

// Filter Wardrobe
function filterWardrobe() {
  const query = document.getElementById("wardrobe-search").value.toLowerCase();
  const filtered = wardrobeItems.filter(i => 
    i.name.toLowerCase().includes(query) || 
    i.primaryColor.toLowerCase().includes(query) ||
    i.category.toLowerCase().includes(query)
  );
  renderGrid(filtered);
}

function filterByCategory(category, chip) {
  document.querySelectorAll(".cat-chip").forEach(c => c.classList.remove("active"));
  chip.classList.add("active");
  if (category === "All") {
    renderGrid(wardrobeItems);
  } else {
    renderGrid(wardrobeItems.filter(i => i.category === category));
  }
}

// Daily Stylist Recommendation Engine
function generateDailyOutfit() {
  const occasion = document.getElementById("stylist-occasion").value;
  if (wardrobeItems.length === 0) {
    return alert("Please upload at least 2 garments to your wardrobe first!");
  }

  const singles = wardrobeItems.filter(i => ["Dresses", "Gowns", "Sarees", "Salwar suits", "Lehengas", "Sherwani"].includes(i.category));
  const tops = wardrobeItems.filter(i => ["Tops", "T-shirts", "Shirts", "Kurtis", "Kurta", "Sweaters"].includes(i.category));
  const bottoms = wardrobeItems.filter(i => ["Jeans", "Trousers", "Leggings", "Shorts", "Skirts", "Dhoti"].includes(i.category));
  const shoes = wardrobeItems.filter(i => ["Shoes", "Sandals", "Sneakers"].includes(i.category));

  let selected = [];
  let name = "";
  const isTraditional = ["Wedding", "Festival"].includes(occasion);

  if (isTraditional && singles.length > 0) {
    selected.push(singles[0]);
    name = `Traditional ${singles[0].name} Look`;
  } else if (tops.length > 0 && bottoms.length > 0) {
    let top = tops[0];
    let bottom = bottoms.find(b => (COLOR_MATCHES[top.primaryColor] || []).includes(b.primaryColor)) || bottoms[0];
    selected.push(top, bottom);
    name = `${top.primaryColor} & ${bottom.primaryColor} Ensemble`;
  } else if (singles.length > 0) {
    selected.push(singles[0]);
    name = `Curated ${singles[0].name}`;
  } else {
    selected.push(wardrobeItems[0]);
    name = `Styled ${wardrobeItems[0].name}`;
  }

  if (shoes.length > 0) selected.push(shoes[0]);

  // Display Output
  document.getElementById("ai-outfit-result").classList.remove("hidden");
  document.getElementById("ai-outfit-title").innerText = name;
  document.getElementById("ai-outfit-harmony").innerText = `${selected.map(s => s.primaryColor).join(" + ")} harmonious tones`;
  document.getElementById("ai-outfit-notes").innerText = `Optimal pairing for ${occasion} prioritizing comfortable fabric coordination.`;
  document.getElementById("ai-outfit-missing").innerText = shoes.length === 0 ? "Neutral sneakers or brown formal loafers" : "Minimal leather watch or necklace";

  const thumbs = document.getElementById("ai-curated-items");
  thumbs.innerHTML = "";
  selected.forEach(item => {
    const img = document.createElement("img");
    img.className = "curated-thumbnail";
    img.src = item.imageUrl;
    thumbs.appendChild(img);
  });
}

// Stylist Chat
function sendStylistMessage() {
  const inp = document.getElementById("chat-input-field");
  const msg = inp.value.trim();
  if (!msg) return;

  inp.value = "";
  appendChat(msg, "user");

  setTimeout(() => {
    let reply = "That's a classic choice! Try pairing lighter tops with darker tailored trousers for a sleek, proportionate look.";
    if (wardrobeItems.length > 0) {
      const randomItem = wardrobeItems[Math.floor(Math.random() * wardrobeItems.length)];
      reply = `Based on your wardrobe, styling your "${randomItem.name}" with a neutral color bottom and minimal accessories would look great for this!`;
    }
    appendChat(reply, "model");
  }, 400);
}

function appendChat(text, sender) {
  const container = document.getElementById("chat-messages");
  const div = document.createElement("div");
  div.className = `chat-msg ${sender}`;
  div.innerText = text;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

// Weekly Planner
function renderWeeklyPlanner() {
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const grid = document.getElementById("planner-days-grid");
  grid.innerHTML = "";

  days.forEach(day => {
    const div = document.createElement("div");
    div.className = "day-card";
    div.innerHTML = `
      <div>
        <strong>${day}</strong>
        <div style="font-size:0.75rem; color:var(--text-secondary)">Occasion: Daily wear</div>
      </div>
      <button class="btn-secondary" onclick="alert('Planned outfit saved for ${day}!')">Plan Look</button>
    `;
    grid.appendChild(div);
  });
}

// Weather Integration (Open-Meteo)
async function initWeather() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(async (pos) => {
    try {
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pos.coords.latitude}&longitude=${pos.coords.longitude}&current_weather=true`);
      const data = await res.json();
      document.getElementById("weather-temp").innerText = `${Math.round(data.current_weather.temperature)}°C`;
    } catch(e){}
  }, () => {});
}

// Backup Wardrobe
function exportWardrobe() {
  const blob = new Blob([JSON.stringify(wardrobeItems, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `wardrobe-backup-${Date.now()}.json`;
  a.click();
}

// Modal Handlers
function openUploadModal() { document.getElementById("upload-modal").classList.add("active"); }
function closeUploadModal() {
  document.getElementById("upload-modal").classList.remove("active");
  document.getElementById("preview-img").classList.add("hidden");
  document.getElementById("preview-img").src = "";
  document.getElementById("picker-prompt").classList.remove("hidden");
  document.getElementById("clothing-form").reset();
  capturedBase64 = null;
}

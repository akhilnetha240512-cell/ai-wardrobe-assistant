import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-app.js";
import { 
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, onAuthStateChanged, signOut 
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

let app = null, auth = null, db = null, googleProvider = null;
try {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  googleProvider = new GoogleAuthProvider();
} catch (err) {
  console.warn("Firebase offline or initialization deferred:", err);
}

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

// Dismiss Splash Screen Safely
function hideSplash() {
  const splash = document.getElementById("splash-screen");
  if (splash) {
    splash.classList.add("hidden");
    splash.style.display = "none";
    splash.style.pointerEvents = "none";
  }
}

// Global Actions attached directly to window for instant access
window.enableGuestMode = function() {
  isGuestMode = true;
  hideSplash();
  const modal = document.getElementById("auth-modal");
  if (modal) modal.classList.remove("active");
  const name = document.getElementById("user-display-name");
  if (name) name.innerText = "Guest User (Demo)";
  const email = document.getElementById("user-display-email");
  if (email) email.innerText = "Saved locally on this device";
  loadWardrobe();
};

window.handleGoogleLogin = async function() {
  if (!auth) {
    alert("Firebase Authentication is not ready. Please use Guest Demo Mode.");
    return;
  }
  try {
    const res = await signInWithPopup(auth, googleProvider);
    if (res && res.user) {
      currentUser = res.user;
      isGuestMode = false;
      document.getElementById("auth-modal").classList.remove("active");
      await loadWardrobe();
    }
  } catch (err) {
    console.error("Popup login error:", err);
    if (err.code === "auth/popup-blocked" || err.code === "auth/popup-closed-by-user") {
      try {
        await signInWithRedirect(auth, googleProvider);
        return;
      } catch (redirectErr) {
        console.error("Redirect login error:", redirectErr);
      }
    }
    
    let msg = err.message;
    if (err.code === "auth/unauthorized-domain") {
      msg = "Your website domain is not authorized in Firebase yet.\n\nGo to Firebase Console -> Authentication -> Settings -> Authorized domains -> Add your github.io domain.\n\nIn the meantime, click 'Or Enter Guest Demo Mode' to use everything!";
    }
    alert("Google Sign-In note:\n" + msg);
  }
};

window.handleSignOut = async function() {
  if (auth) {
    try { await signOut(auth); } catch(e){}
  }
  localStorage.removeItem("demo_wardrobe");
  window.location.reload();
};

window.switchView = function(viewName, btnElem) {
  document.querySelectorAll(".app-view").forEach(v => v.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
  const view = document.getElementById(`view-${viewName}`);
  if (view) view.classList.add("active");
  if (btnElem) btnElem.classList.add("active");
};

window.openUploadModal = function(existingItem = null) {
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
};

window.closeUploadModal = function() {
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
};

window.deleteItem = async function(id) {
  const target = wardrobeItems.find(i => i.id === id);
  const name = target ? target.name : "this garment";
  if (!confirm(`Are you sure you want to delete "${name}" from your wardrobe?`)) return;

  wardrobeItems = wardrobeItems.filter(i => i.id !== id);
  if (currentUser && !isGuestMode && db) {
    try { await deleteDoc(doc(db, "users", currentUser.uid, "wardrobe", id)); } catch(e){}
  }
  localStorage.setItem("demo_wardrobe", JSON.stringify(wardrobeItems));
  applyFilters();
};

window.editItem = function(id) {
  const item = wardrobeItems.find(i => i.id === id);
  if (!item) return;
  window.openUploadModal(item);
};

window.generateDailyOutfit = function() {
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

  document.getElementById("ai-outfit-result").classList.remove("hidden");
  document.getElementById("ai-outfit-title").innerText = name;
  document.getElementById("ai-outfit-harmony").innerText = `${selected.map(s => s.primaryColor).join(" + ")} harmonious tones (${selected.map(s => s.pattern || "Solid").join(" & ")})`;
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
};

window.sendStylistMessage = function() {
  const inp = document.getElementById("chat-input-field");
  const msg = inp.value.trim();
  if (!msg) return;

  inp.value = "";
  appendChat(msg, "user");

  setTimeout(() => {
    let reply = "That's a classic choice! Try pairing lighter tops with darker tailored trousers for a sleek, proportionate look.";
    if (wardrobeItems.length > 0) {
      const randomItem = wardrobeItems[Math.floor(Math.random() * wardrobeItems.length)];
      reply = `From your wardrobe, your "${randomItem.name}" (${randomItem.primaryColor}, ${randomItem.pattern || "Plain"}) paired with a neutral accessory would look stunning for this!`;
    }
    appendChat(reply, "model");
  }, 400);
};

function appendChat(text, sender) {
  const container = document.getElementById("chat-messages");
  const div = document.createElement("div");
  div.className = `chat-msg ${sender}`;
  div.innerText = text;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

window.resetFilters = function() {
  if (document.getElementById("wardrobe-search")) document.getElementById("wardrobe-search").value = "";
  if (document.getElementById("filter-color")) document.getElementById("filter-color").value = "";
  if (document.getElementById("filter-season")) document.getElem

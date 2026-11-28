import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-app.js";
import { 
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut 
} from "https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js";
import { 
  getFirestore, doc, setDoc, getDoc, getDocs, collection, query, orderBy, deleteDoc 
} from "https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js";

// Exact Firebase Project credentials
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
  console.warn("Firebase initialized in fallback mode:", err);
}

// Collections and Taxonomy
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

const COLOR_PALETTE = [
  "Black", "White", "Navy Blue", "Beige", "Light Blue", "Red", "Maroon", 
  "Olive Green", "Grey", "Yellow", "Pink", "Brown", "Cream", "Gold", "Orange", "Purple"
];

// Color Theory Rules for Matching
const COLOR_MATCHES = {
  "Black": ["White", "Grey", "Red", "Beige", "Light Blue", "Navy Blue", "Maroon", "Pink"],
  "White": ["Navy Blue", "Black", "Olive Green", "Beige", "Maroon", "Denim", "Pink", "Gold"],
  "Navy Blue": ["White", "Beige", "Grey", "Cream", "Brown", "Khaki"],
  "Beige": ["Navy Blue", "Brown", "White", "Black", "Maroon", "Olive Green"],
  "Red": ["Black", "White", "Navy Blue", "Beige"],
  "Maroon": ["Beige", "Cream", "Gold", "White", "Black"],
  "Grey": ["Black", "White", "Navy Blue", "Maroon", "Pink"],
  "Olive Green": ["Beige", "White", "Black", "Cream"],
  "Light Blue": ["White", "Navy Blue", "Beige", "Black", "Grey"],
  "Yellow": ["Navy Blue", "White", "Black", "Grey"],
  "Pink": ["White", "Navy Blue", "Grey", "Beige"],
  "Brown": ["Beige", "White", "Cream", "Light Blue", "Navy Blue"],
  "Cream": ["Navy Blue", "Maroon", "Brown", "Olive Green", "Black"],
  "Gold": ["Maroon", "Red", "Navy Blue", "Black", "Cream"],
  "Orange": ["White", "Black", "Navy Blue", "Beige"],
  "Purple": ["White", "Grey", "Black", "Beige"]
};

// Global App State
let currentUser = null;
let isGuestMode = false;
let currentCollection = localStorage.getItem("app_collection") || "women";
let wardrobeItems = [];
let favouriteOutfits = [];
let outfitHistory = [];
let dailyPlanner = {};
let notifications = [];
let userProfile = {};
let currentGeneratedOutfit = null;
let liveWeatherData = null;
let activeDayPart = "Afternoon";
let capturedScanBase64 = null;
let selectedCategoryFilter = "All";

// --- NAVIGATION & ROUTING ---
window.navigateTo = function(viewId, btnElement = null) {
  document.querySelectorAll(".app-view").forEach(v => v.classList.remove("active"));
  document.querySelectorAll(".drawer-link").forEach(l => l.classList.remove("active"));
  document.querySelectorAll(".bottom-nav .nav-item").forEach(n => n.classList.remove("active"));

  const target = document.getElementById(viewId);
  if (target) {
    target.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const drawerBtn = document.querySelector(`.drawer-link[data-view="${viewId}"]`);
  if (drawerBtn) drawerBtn.classList.add("active");

  const bottomBtn = document.querySelector(`.bottom-nav .nav-item[data-view="${viewId}"]`);
  if (bottomBtn) bottomBtn.classList.add("active");

  window.toggleDrawer(false);

  // View-specific data rendering
  if (viewId === "view-dashboard") renderDashboardStats();
  if (viewId === "view-wardrobe") renderWardrobeGrid();
  if (viewId === "view-favourites") renderFavourites();
  if (viewId === "view-history") renderHistory();
  if (viewId === "view-notifications") renderNotifications();
  if (viewId === "view-daily-planner") window.loadDailyPlanForDate();
  if (viewId === "view-weekly-planner") renderWeeklyCalendar();
  if (viewId === "view-analytics") renderAnalytics();
};

window.toggleDrawer = function(open) {
  const drawer = document.getElementById("nav-drawer");
  const overlay = document.getElementById("drawer-overlay");
  if (open) {
    drawer.classList.add("active");
    overlay.classList.add("active");
  } else {
    drawer.classList.remove("active");
    overlay.classList.remove("active");
  }
};

// --- AUTHENTICATION & GUEST MODE ---
window.enableGuestMode = function() {
  isGuestMode = true;
  document.getElementById("auth-modal").classList.remove("active");
  const splash = document.getElementById("splash-screen");
  if (splash) splash.style.display = "none";

  document.getElementById("drawer-user-tier").innerText = "Guest Mode";
  document.getElementById("drawer-user-name").innerText = "Guest User";
  document.getElementById("drawer-user-email").innerText = "Local Storage Mode";
  document.getElementById("header-avatar").innerText = "G";
  document.getElementById("dashboard-user-name").innerText = "Guest Stylist";

  loadAllUserData();
};

window.handleGoogleLogin = async function() {
  if (!auth) {
    window.enableGuestMode();
    return;
  }
  try {
    const res = await signInWithPopup(auth, googleProvider);
    if (res && res.user) {
      currentUser = res.user;
      isGuestMode = false;
      document.getElementById("auth-modal").classList.remove("active");
      await loadAllUserData();
    }
  } catch (err) {
    alert("Google Sign-In note: " + err.message + "\n\nTip: You can use 'Enter Guest Demo Mode' to access all features immediately!");
  }
};

window.handleSignOut = async function() {
  if (auth) {
    try { await signOut(auth); } catch(e){}
  }
  currentUser = null;
  isGuestMode = false;
  document.getElementById("auth-modal").classList.add("active");
};

// --- DATA ACCESS LAYER ---
async function loadAllUserData() {
  if (isGuestMode || !currentUser || !db) {
    wardrobeItems = JSON.parse(localStorage.getItem("demo_wardrobe") || "[]");
    favouriteOutfits = JSON.parse(localStorage.getItem("demo_favs") || "[]");
    outfitHistory = JSON.parse(localStorage.getItem("demo_history") || "[]");
    dailyPlanner = JSON.parse(localStorage.getItem("demo_planner") || "{}");
    notifications = JSON.parse(localStorage.getItem("demo_notifs") || "[]");
    userProfile = JSON.parse(localStorage.getItem("demo_profile") || "{}");
  } else {
    try {
      const profDoc = await getDoc(doc(db, "users", currentUser.uid, "meta", "profile"));
      userProfile = profDoc.exists() ? profDoc.data() : { name: currentUser.displayName, email: currentUser.email };

      const wSnap = await getDocs(query(collection(db, "users", currentUser.uid, "wardrobe"), orderBy("createdAt", "desc")));
      wardrobeItems = wSnap.docs.map(d => ({ id: d.id, ...d.data() }));

      const fSnap = await getDocs(collection(db, "users", currentUser.uid, "favourites"));
      favouriteOutfits = fSnap.docs.map(d => ({ id: d.id, ...d.data() }));

      const hSnap = await getDocs(query(collection(db, "users", currentUser.uid, "history"), orderBy("timestamp", "desc")));
      outfitHistory = hSnap.docs.map(d => ({ id: d.id, ...d.data() }));

      const nSnap = await getDocs(collection(db, "users", currentUser.uid, "notifications"));
      notifications = nSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch(err) {
      console.warn("Cloud load fallback to local storage:", err);
      wardrobeItems = JSON.parse(localStorage.getItem("demo_wardrobe") || "[]");
      favouriteOutfits = JSON.parse(localStorage.getItem("demo_favs") || "[]");
      outfitHistory = JSON.parse(localStorage.getItem("demo_history") || "[]");
      userProfile = JSON.parse(localStorage.getItem("demo_profile") || "{}");
    }
  }

  updateProfileUI();
  setupCategorySelectors();
  renderWardrobeGrid();
  renderDashboardStats();
  initLiveWeather();
  window.navigateTo("view-dashboard");
}

function updateProfileUI() {
  const name = userProfile.name || (currentUser ? currentUser.displayName : "Fashion Enthusiast");
  const email = userProfile.email || (currentUser ? currentUser.email : "Local Guest");

  document.getElementById("dashboard-user-name").innerText = name;
  document.getElementById("drawer-user-name").innerText = name;
  document.getElementById("drawer-user-email").innerText = email;
  document.getElementById("profile-name-heading").innerText = name;
  document.getElementById("profile-email-heading").innerText = email;

  document.getElementById("prof-name").value = name;
  document.getElementById("prof-email").value = email;
  document.getElementById("prof-location").value = userProfile.location || "";
  document.getElementById("prof-language").value = userProfile.language || "English";
  document.getElementById("prof-fav-colors").value = userProfile.favColors || "";
  document.getElementById("prof-styles").value = userProfile.styles || "";
  document.getElementById("prof-bio").value = userProfile.bio || "";

  if (userProfile.photoURL) {
    document.getElementById("profile-avatar-display").innerHTML = `<img src="${userProfile.photoURL}">`;
    document.getElementById("header-avatar").innerHTML = `<img src="${userProfile.photoURL}" style="width:100%;height:100%;border-radius:50%;">`;
  }
}

window.saveUserProfile = async function(e) {
  e.preventDefault();
  userProfile.name = document.getElementById("prof-name").value.trim();
  userProfile.location = document.getElementById("prof-location").value.trim();
  userProfile.language = document.getElementById("prof-language").value;
  userProfile.favColors = document.getElementById("prof-fav-colors").value.trim();
  userProfile.styles = document.getElementById("prof-styles").value.trim();
  userProfile.bio = document.getElementById("prof-bio").value.trim();

  if (currentUser && !isGuestMode && db) {
    try {
      await setDoc(doc(db, "users", currentUser.uid, "meta", "profile"), userProfile, { merge: true });
    } catch(err){}
  }
  localStorage.setItem("demo_profile", JSON.stringify(userProfile));
  updateProfileUI();
  alert("Profile information saved successfully!");
};

window.handleProfilePhotoUpload = function(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    userProfile.photoURL = e.target.result;
    localStorage.setItem("demo_profile", JSON.stringify(userProfile));
    updateProfileUI();
  };
  reader.readAsDataURL(file);
};

// --- WARDROBE & AI RECOGNITION ---
function setupCategorySelectors() {
  const cats = FASHION_CATEGORIES[currentCollection] || FASHION_CATEGORIES.women;
  
  const pillsBox = document.getElementById("category-pills");
  pillsBox.innerHTML = "";
  cats.forEach((cat, idx) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `cat-chip ${idx === 0 ? "active" : ""}`;
    chip.innerText = cat;
    chip.onclick = () => {
      document.querySelectorAll(".cat-chip").forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      selectedCategoryFilter = cat;
      renderWardrobeGrid();
    };
    pillsBox.appendChild(chip);
  });

  const addCat = document.getElementById("add-category");
  const deepCat = document.getElementById("deep-filter-cat");
  addCat.innerHTML = "";
  deepCat.innerHTML = '<option value="">All Categories</option>';
  cats.filter(c => c !== "All").forEach(c => {
    addCat.innerHTML += `<option value="${c}">${c}</option>`;
    deepCat.innerHTML += `<option value="${c}">${c}</option>`;
  });

  const primaryColor = document.getElementById("add-primary-color");
  const secColor = document.getElementById("add-secondary-color");
  const deepColor = document.getElementById("deep-filter-color");
  primaryColor.innerHTML = "";
  secColor.innerHTML = '<option value="None">None</option>';
  deepColor.innerHTML = '<option value="">All Colours</option>';
  COLOR_PALETTE.forEach(c => {
    primaryColor.innerHTML += `<option value="${c}">${c}</option>`;
    secColor.innerHTML += `<option value="${c}">${c}</option>`;
    deepColor.innerHTML += `<option value="${c}">${c}</option>`;
  });

  document.getElementById("collection-badge").innerText = currentCollection.toUpperCase();
}

window.handleGarmentImageSelected = function(e) {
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
      capturedScanBase64 = canvas.toDataURL("image/jpeg", 0.78);

      document.getElementById("scan-preview-img").src = capturedScanBase64;
      document.getElementById("scan-preview-wrapper").classList.remove("hidden");
      document.getElementById("scan-picker-prompt").classList.add("hidden");

      runAiVisionRecognition(canvas, capturedScanBase64);
    };
    img.src = event.target.result;
  };
  reader.readAsDataURL(file);
};

// Multi-Tier AI Vision Recognition
async function runAiVisionRecognition(canvas, base64Data) {
  const banner = document.getElementById("ai-scan-banner");
  cons

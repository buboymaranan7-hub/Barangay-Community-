const $ = (selector) => document.querySelector(selector);
const ACTIVE_VIEW_KEY = "kalinga_active_view";
const VALID_VIEWS = new Set([
  "home",
  "feed",
  "notifications",
  "account",
  "messages",
  "users",
  "announcements",
  "incidents",
  "appointments",
  "concerns",
  "groups",
  "transport",
  "assistance",
  "staff"
]);

const APPOINTMENT_SERVICES = [
  {
    type: "Barangay Clearance",
    subtitle: "Click to request document",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="9" y1="15" x2="15" y2="15"></line></svg>`
  },
  {
    type: "Certificate of Residency",
    subtitle: "Click to request document",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"></path><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"></path><path d="M9 21v-6h6v6"></path></svg>`
  },
  {
    type: "Certificate of Indigency",
    subtitle: "Click to request document",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="M9 12l2 2 4-4"></path></svg>`
  },
  {
    type: "Cedula",
    subtitle: "Click to request document",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="7" y1="9" x2="17" y2="9"></line><line x1="7" y1="13" x2="13" y2="13"></line></svg>`
  },
  {
    type: "Business Permit",
    subtitle: "Click to request document",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"></rect><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"></path><line x1="12" y1="12" x2="12" y2="16"></line><line x1="10" y1="14" x2="14" y2="14"></line></svg>`
  },
  {
    type: "Barangay ID",
    subtitle: "Click to request document",
    icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"></rect><circle cx="8" cy="12" r="2"></circle><path d="M5 16c.8-1.2 1.8-1.8 3-1.8s2.2.6 3 1.8"></path><line x1="14" y1="10" x2="19" y2="10"></line><line x1="14" y1="14" x2="18" y2="14"></line></svg>`
  }
];

const FEATURE_META = {
  feed: {
    eyebrow: "LOST & FOUND RECORDS",
    title: "Lost & Found",
    subtitle: "Your reports, claim requests, and unread updates based on Lost & Found.",
    view: "feed"
  },
  appointments: {
    eyebrow: "DOCUMENTS & APPOINTMENTS",
    title: "Documents & Appointments",
    subtitle: "Service bookings, pending approvals, and scheduled appointments.",
    view: "appointments"
  },
  incidents: {
    eyebrow: "INCIDENT & MEDIATION RECORDS",
    title: "Incident Reports",
    subtitle: "Filed incident reports, mediation dates, and case statuses.",
    view: "incidents"
  },
  concerns: {
    eyebrow: "COMMUNITY CONCERNS",
    title: "Community Concerns",
    subtitle: "Submitted neighborhood concerns, open tickets, and resolved items.",
    view: "concerns"
  },
  assistance: {
    eyebrow: "AYUDA ASSISTANCE",
    title: "Ayuda Assistance",
    subtitle: "Submitted assistance claims, verification status, and reference codes.",
    view: "assistance"
  },
  announcements: {
    eyebrow: "OFFICIAL NOTICES",
    title: "Announcements & Hotlines",
    subtitle: "Posted barangay announcements and urgent advisories.",
    view: "announcements"
  },
  transport: {
    eyebrow: "TRANSPORTATION ACCESSIBILITY",
    title: "Transportation (TODA)",
    subtitle: "Registered TODA groups, available tricycle units, and fleet totals.",
    view: "transport"
  },
  groups: {
    eyebrow: "COMMUNITY GROUPS",
    title: "Community Groups",
    subtitle: "Neighborhood groups, active memberships, and member counts.",
    view: "groups"
  }
};

let currentUser = null;
let selectedAssistanceProgram = "";
let postsCache = [];
let usersCache = [];
let staffSchedulesCache = [];
let latestAdminAnalytics = null;
let homeFeatureData = {
  posts: [],
  claims: [],
  unreadNotifications: 0,
  announcements: [],
  incidents: [],
  appointments: [],
  concerns: [],
  assistanceClaims: [],
  todas: [],
  groups: []
};

let activeInspectedFeature = null;
let currentBox = "chats";
let currentTab = "all";
let userRoleFilter = "all";
let messageSearchQuery = "";
let activeConversationId = null;
let isSendingMessage = false;
let activeModalPostId = null;
let pendingClaimPostId = null;
let pendingDeletePostId = null;
let pendingDeleteUserId = null;
let pendingDeleteUserName = "";
let selectedImageFile = null;
let selectedImageUrl = null;
const sentTimestamps = new Map();

function dedupeById(items = []) {
  const seen = new Set();
  return (items || []).filter((item) => {
    const key =
      item && item.id !== undefined && item.id !== null
        ? `id:${item.id}`
        : `row:${String(item?.full_name || "")
            .trim()
            .toLowerCase()}|${String(item?.service_type || "")
            .trim()
            .toLowerCase()}|${String(item?.purpose || "")
            .trim()
            .toLowerCase()}|${String(item?.created_at || item?.appointment_date || "").trim()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function getSavedView(isAdmin, canAccessStaff) {
  const saved = localStorage.getItem(ACTIVE_VIEW_KEY);
  if (!saved || !VALID_VIEWS.has(saved)) return "home";
  if (saved === "users" && !isAdmin) return "home";
  if (saved === "staff" && !canAccessStaff) return "home";
  return saved;
}

let activeRequests = 0;

async function api(url, options = {}) {
  activeRequests++;
  document.body.classList.add("requests-pending");
  try {
    const isForm = options.body instanceof FormData;
    const response = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers: {
        ...(isForm ? {} : { "Content-Type": "application/json" }),
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
  } finally {
    activeRequests = Math.max(0, activeRequests - 1);
    if (!activeRequests) document.body.classList.remove("requests-pending");
  }
}

let toastTimer = null;

function toast(message) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

window.showToast = toast;

function escapeHtml(value = "") {
  return String(value).replace(/[&<>'"]/g, (c) => ({
    "&": "&",
    "<": "<",
    ">": ">",
    '"': '"',
    "'": "'"
  }[c]));
}

function getFeatureKeyFromEl(el) {
  if (!el) return "";
  return String(
    el.dataset.feature ||
      el.dataset.inspectFeature ||
      el.dataset.featureDir ||
      el.getAttribute("data-feature") ||
      el.getAttribute("data-inspect-feature") ||
      el.getAttribute("data-feature-dir") ||
      ""
  ).trim();
}

function syncSearchClearButton() {
  const clearBtn = $("#clear-search-messages");
  const input = $("#search-messages");
  if (input && input.value !== messageSearchQuery) {
    input.value = messageSearchQuery;
  }
  if (clearBtn) {
    clearBtn.classList.toggle("hidden", !messageSearchQuery.length);
  }
}

function userAvatarSvg(size = 16) {
  return `<span class="user-avatar-icon" aria-hidden="true">
    <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
      <circle cx="12" cy="7" r="4"></circle>
    </svg>
  </span>`;
}

function setActiveNavTab(view) {
  document.querySelectorAll("[data-view]").forEach((el) => {
    el.classList.toggle("active", el.dataset.view === view);
  });
}

function isStaffLikeAccount(user) {
  if (!user) return false;
  const role = String(user.role || "").toLowerCase();
  const status = String(user.staffStatus || user.staff_status || "").toLowerCase();
  return role === "staff" || status === "pending" || status === "approved" || status === "active";
}

function isProfileComplete(user) {
  if (!user) return false;
  if (user.role === "admin") return true;
  const hasName = Boolean(String(user.fullName || user.full_name || "").trim());
  const hasPhone = Boolean(
    String(user.phone || user.contactNumber || user.contact_number || "").trim()
  );
  if (!hasName || !hasPhone) return false;
  if (isStaffLikeAccount(user)) {
    return Boolean(String(user.staffPosition || user.staff_position || user.position || "").trim());
  }
  return Boolean(String(user.address || user.purok || "").trim());
}

function syncProfileGate(user) {
  const gateView = $("#profile-gate-view");
  const shellLayout = $(".app-shell-layout");
  if (!user) {
    gateView?.classList.add("hidden");
    shellLayout?.classList.remove("hidden");
    return false;
  }

  const locked = !isProfileComplete(user);
  gateView?.classList.toggle("hidden", !locked);
  shellLayout?.classList.toggle("hidden", locked);

  if (locked) {
    const staffMode = isStaffLikeAccount(user);
    $("#gate-resident-fields")?.classList.toggle("hidden", staffMode);
    $("#gate-staff-fields")?.classList.toggle("hidden", !staffMode);
    if ($("#profile-gate-title")) {
      $("#profile-gate-title").textContent = staffMode
        ? "Complete Your Barangay Staff Profile"
        : "Complete Your Resident Profile";
    }
    if ($("#profile-gate-subtitle")) {
      $("#profile-gate-subtitle").textContent =
        user.staffStatus === "pending"
          ? "Your staff request is pending admin approval. Fill out your staff details now so your record is ready."
          : "Please complete your required profile details before accessing any features or services.";
    }
  }

  if ($("#gate-fullname")) $("#gate-fullname").value = user.fullName || user.full_name || "";
  if ($("#gate-phone")) $("#gate-phone").value = user.phone || user.contact_number || "";
  if ($("#gate-address")) $("#gate-address").value = user.address || user.purok || "";
  if ($("#gate-residency"))
    $("#gate-residency").value = user.residencyStatus || user.residency_status || "";
  if ($("#gate-position"))
    $("#gate-position").value = user.staffPosition || user.staff_position || user.position || "";
  if ($("#gate-department")) $("#gate-department").value = user.department || "";
  if ($("#gate-notes")) $("#gate-notes").value = user.bioOrNotes || user.notes || "";
  return locked;
}

function clearAyudaVerificationForm() {
  const form = $("#assistance-identity-form");
  if (form) form.reset();
  if ($("#assistance-ocr-text")) $("#assistance-ocr-text").value = "";
  if ($("#assistance-ocr-status")) $("#assistance-ocr-status").textContent = "The ID image will be checked by staff. You may submit even if your name does not exactly match the Ayuda list.";
}

function showView(view, { scrollTop = true } = {}) {
  if (view !== "assistance") clearAyudaVerificationForm();
  if (currentUser && syncProfileGate(currentUser)) return;
  const isAdmin = !!(currentUser && currentUser.role === "admin");
  const canAccessStaff = !!(currentUser && ["admin", "staff"].includes(currentUser.role));

  if (
    !VALID_VIEWS.has(view) ||
    (view === "users" && !isAdmin) ||
    (view === "staff" && !canAccessStaff)
  ) {
    view = "home";
  }

  localStorage.setItem(ACTIVE_VIEW_KEY, view);
  setActiveNavTab(view);

  document.querySelectorAll(".page-view").forEach((el) => {
    if (el.id === "profile-gate-view") return;
    el.classList.toggle("hidden", el.id !== `${view}-view`);
  });

  document.querySelector(".workspace")?.classList.remove("is-loading");
  if (scrollTop) {
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  if (view === "home") loadDashboard();
  if (view === "notifications") loadNotifications(true);
  if (view === "account") loadClaims();
  if (view === "feed") loadPosts();
  if (view === "messages") loadConversations();
  if (view === "users") loadUsers();
  if (
    [
      "announcements",
      "incidents",
      "appointments",
      "concerns",
      "groups",
      "transport",
      "assistance",
      "staff"
    ].includes(view)
  ) {
    loadBarangayModule(view);
  }
}

function renderServiceCards() {
  const grid = $("#service-cards-grid");
  if (!grid) return;
  grid.innerHTML = APPOINTMENT_SERVICES.map(
    (item) => `
      <button type="button" class="service-option-card" data-select-service="${escapeHtml(item.type)}">
        <div class="service-card-top">
          <span class="service-icon-box" aria-hidden="true">${item.icon}</span>
          <span class="badge-available">Available</span>
        </div>
        <strong>${escapeHtml(item.type)}</strong>
        <span class="muted">${escapeHtml(item.subtitle)}</span>
      </button>
    `
  ).join("");
}

function openAppointmentModal(serviceType) {
  const modal = $("#appointment-modal-backdrop");
  if (!modal) return;
  if ($("#appt-service-type")) $("#appt-service-type").value = serviceType || "Barangay Clearance";
  if ($("#appt-modal-title"))
    $("#appt-modal-title").textContent = `Request ${serviceType || "Document"}`;
  if ($("#appt-full-name"))
    $("#appt-full-name").value = currentUser?.fullName || currentUser?.full_name || "";
  if ($("#appt-contact-number"))
    $("#appt-contact-number").value = currentUser?.phone || currentUser?.contact_number || "";
  if ($("#appt-address"))
    $("#appt-address").value = currentUser?.address || currentUser?.purok || "";
  if ($("#appt-purpose")) $("#appt-purpose").value = "";
  modal.classList.remove("hidden");
  setTimeout(() => $("#appt-date")?.focus(), 0);
}

function closeAppointmentModal() {
  $("#appointment-modal-backdrop")?.classList.add("hidden");
}

function openRequestSentModal() {
  $("#request-sent-modal-backdrop")?.classList.remove("hidden");
  setTimeout(() => $("#request-sent-ok")?.focus(), 0);
}

function closeRequestSentModal() {
  $("#request-sent-modal-backdrop")?.classList.add("hidden");
}

function setUser(user) {
  currentUser = user;
  const isAdmin = !!(user && user.role === "admin");
  const isStaffOrAdmin = !!(user && ["admin", "staff"].includes(user.role));

  $("#auth-view")?.classList.toggle("hidden", !!user);
  $("#app-view")?.classList.toggle("hidden", !user);

  if ($("#user-area")) {
    $("#user-area").innerHTML = user
      ? `<span class="top-avatar">${escapeHtml(
          user.fullName
            .split(/\s+/)
            .map((x) => x[0])
            .slice(0, 2)
            .join("")
            .toUpperCase()
        )}</span><span>${escapeHtml(user.fullName)}</span><button id="logout" class="secondary">Log out</button>`
      : "";
  }

  if (user) {
    if (syncProfileGate(user)) return;
    const initials = user.fullName
      .split(/\s+/)
      .map((x) => x[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();

    if ($("#sidebar-avatar")) $("#sidebar-avatar").textContent = initials;
    if ($("#sidebar-name")) $("#sidebar-name").textContent = user.fullName;
    if ($("#sidebar-role")) {
      $("#sidebar-role").textContent =
        user.role === "admin"
          ? "Administrator"
          : user.role === "staff"
          ? `Barangay Staff${user.staffPosition ? ` · ${user.staffPosition}` : ""}`
          : user.staffStatus === "pending"
          ? "Resident Staff Pending Approval"
          : "Resident Portal";
    }
    if ($("#account-role-badge")) {
      $("#account-role-badge").textContent =
        user.role === "admin"
          ? "Administrator"
          : user.role === "staff"
          ? "Barangay Staff"
          : "Resident Account";
    }

    $("#admin-analytics")?.classList.toggle("hidden", !isAdmin);

    if ($("#dashboard-title")) {
      $("#dashboard-title").textContent =
        user.role === "admin"
          ? "Administrator Dashboard"
          : user.role === "staff"
          ? "Staff Dashboard"
          : "Resident Dashboard";
    }
    if ($("#dashboard-description")) {
      $("#dashboard-description").textContent =
        user.role === "admin"
          ? "Monitor registrations, service requests, and barangay activity."
          : user.role === "staff"
          ? "Log your attendance, update duty schedules, and manage community services."
          : "Access barangay services, track your requests, and stay informed.";
    }

    $("#admin-panel")?.classList.toggle("hidden", !isAdmin);
    $("#announcement-admin")?.classList.toggle("hidden", !isAdmin);
    $("#group-admin")?.classList.remove("hidden");
    $("#transport-admin")?.classList.toggle("hidden", !isStaffOrAdmin);
    $("#assistance-admin")?.classList.toggle("hidden", !isAdmin);
    $("#staff-admin")?.classList.toggle("hidden", !isAdmin);
    $("#staff-only-panel")?.classList.toggle("hidden", !isStaffOrAdmin);
    $("#staff-schedule-panel")?.classList.toggle("hidden", !isStaffOrAdmin);
    $("#assistance-staff")?.classList.toggle("hidden", !isStaffOrAdmin);
    $("#nav-staff")?.classList.toggle("hidden", !isStaffOrAdmin);
    $("#nav-users")?.classList.toggle("hidden", !isAdmin);

    renderServiceCards();
    const initialView = getSavedView(isAdmin, isStaffOrAdmin);
    showView(initialView, { scrollTop: false });

    if (initialView !== "feed") loadPosts();
    loadDashboard();
    if (initialView !== "notifications") loadNotifications();
    if (initialView !== "messages") loadConversations();

    if (isAdmin) {
      loadAdmin();
      if (initialView !== "users") loadUsers();
    } else {
      usersCache = [];
      renderUsersList([]);
    }
  } else {
    syncProfileGate(null);
    localStorage.removeItem(ACTIVE_VIEW_KEY);
    $("#nav-staff")?.classList.add("hidden");
    $("#nav-users")?.classList.add("hidden");
    usersCache = [];
    renderUsersList([]);
  }
}

$("#profile-gate-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.target));
  const payload = {
    fullName: String(raw.fullName || "").trim(),
    phone: String(raw.phone || "").trim(),
    address: String(raw.address || "").trim(),
    residencyStatus: String(raw.residencyStatus || "").trim(),
    position: String(raw.position || "").trim(),
    department: String(raw.department || "").trim(),
    notes: String(raw.bioOrNotes || "").trim()
  };

  try {
    const r = await api("/api/account/profile", {
      method: "PUT",
      body: JSON.stringify(payload)
    });
    const updatedUser = r.user || {
      ...currentUser,
      ...payload,
      staffPosition: payload.position || currentUser?.staffPosition,
      profileCompleted: true
    };
    setUser(updatedUser);
    toast(r.message || "Profile saved.");
  } catch (err) {
    if ($("#profile-gate-message")) $("#profile-gate-message").textContent = err.message;
    toast(err.message);
  }
});

function closePostModal() {
  activeModalPostId = null;
  $("#post-modal-backdrop")?.classList.add("hidden");
  $("#post-detail-panel")?.classList.add("hidden");
}

function openClaimModal(postId) {
  pendingClaimPostId = Number(postId);
  const input = $("#claim-message-input");
  if (input) input.value = "I believe this item belongs to me.";
  $("#claim-modal-backdrop")?.classList.remove("hidden");
  setTimeout(() => {
    input?.focus();
    input?.select();
  }, 0);
}

function closeClaimModal() {
  pendingClaimPostId = null;
  $("#claim-modal-backdrop")?.classList.add("hidden");
}

function openConfirmDeleteModal(postId) {
  pendingDeletePostId = Number(postId);
  pendingDeleteUserId = null;
  pendingDeleteUserName = "";
  const msg = $("#confirm-modal-message");
  const yesBtn = $("#confirm-modal-yes");
  if (msg) msg.textContent = "Delete this post?";
  if (yesBtn) yesBtn.textContent = "Delete post";
  $("#confirm-modal-backdrop")?.classList.remove("hidden");
  setTimeout(() => $("#confirm-modal-yes")?.focus(), 0);
}

function openConfirmDeleteUserModal(userId, userName) {
  pendingDeleteUserId = Number(userId);
  pendingDeleteUserName = userName || "this user";
  pendingDeletePostId = null;
  const msg = $("#confirm-modal-message");
  const yesBtn = $("#confirm-modal-yes");
  if (msg) msg.textContent = `Delete all conversations with ${pendingDeleteUserName}?`;
  if (yesBtn) yesBtn.textContent = "Delete chats";
  $("#confirm-modal-backdrop")?.classList.remove("hidden");
  setTimeout(() => $("#confirm-modal-yes")?.focus(), 0);
}

function closeConfirmDeleteModal() {
  pendingDeletePostId = null;
  pendingDeleteUserId = null;
  pendingDeleteUserName = "";
  $("#confirm-modal-backdrop")?.classList.add("hidden");
}

let postPage = 1;
const POSTS_PER_PAGE = 8;

function renderPosts(posts, target = "#feed", emptyText = "No matching reports found.") {
  const feed = $(target);
  if (!feed) return;
  const visible = dedupeById(posts || []).filter((p) => p.status !== "rejected");

  if (!visible.length) {
    const emptyAction =
      target === "#home-feed"
        ? `<div style="margin-top:10px;"><button type="button" class="primary" id="show-post-form">Submit a Lost & Found report</button></div>`
        : "";
    feed.innerHTML = `<div class="empty">${escapeHtml(emptyText)}${emptyAction}</div>`;
    if (target === "#feed") $("#post-pagination")?.remove();
    return;
  }

  const paginated = target === "#feed";
  const pages = paginated ? Math.max(1, Math.ceil(visible.length / POSTS_PER_PAGE)) : 1;
  if (paginated) postPage = Math.min(postPage, pages);
  const shown = paginated
    ? visible.slice((postPage - 1) * POSTS_PER_PAGE, postPage * POSTS_PER_PAGE)
    : visible;

  feed.innerHTML = shown
    .map((post) => {
      const own = currentUser && Number(post.user_id) === Number(currentUser.id);
      const image = post.image_url
        ? `<img class="post-image" src="${escapeHtml(post.image_url)}" alt="Item photo" loading="lazy">`
        : "";
      return `
        <article class="post-card">
          <div class="post-top">
            <span class="pill ${escapeHtml(post.item_type)}">${escapeHtml(post.item_type)}</span>
            <span class="pill ${escapeHtml(post.status)}">${escapeHtml(post.status)}</span>
          </div>
          <h3>${escapeHtml(post.item_name)}</h3>
          ${image}
          <p>${escapeHtml(post.description)}</p>
          <div class="post-meta">
            <span>${escapeHtml(post.location)}</span>
            <span>${escapeHtml(post.item_date)}</span>
            <span>By ${escapeHtml(post.author_name || "You")}</span>
          </div>
          <div class="post-actions">
            <button type="button" class="primary" data-open-post="${post.id}">View post</button>
            ${
              own
                ? `<button type="button" class="secondary" data-delete="${post.id}">Delete post</button>`
                : ""
            }
          </div>
        </article>
      `;
    })
    .join("");

  if (paginated) {
    $("#post-pagination")?.remove();
    if (pages > 1) {
      feed.insertAdjacentHTML(
        "afterend",
        `<div class="pagination" id="post-pagination">
          <button class="secondary" data-post-page="${postPage - 1}" ${
          postPage === 1 ? "disabled" : ""
        }>Previous</button>
          <span>Page ${postPage} of ${pages} (${visible.length} reports)</span>
          <button class="secondary" data-post-page="${postPage + 1}" ${
          postPage === pages ? "disabled" : ""
        }>Next</button>
        </div>`
      );
    }
  }
}

async function openPostDetail(id) {
  try {
    const postId = Number(id);
    const result = await api(`/api/posts/${postId}`);
    const found = result.post;
    activeModalPostId = postId;
    if (!postsCache.some((p) => Number(p.id) === postId)) postsCache.push(found);

    const own = currentUser && Number(found.user_id) === Number(currentUser.id);
    const canClaim = !own && found.status === "approved";
    const canMessage = !own && found.user_id;
    const canDelete = !!own;
    const canMarkClaimed = own && found.status === "approved";

    const image = found.image_url
      ? `<img class="modal-post-image" src="${escapeHtml(found.image_url)}" alt="Item photo">`
      : "";

    $("#post-modal-body").innerHTML = `
      <div class="post-top">
        <span class="pill ${escapeHtml(found.item_type)}">${escapeHtml(found.item_type)}</span>
        <span class="pill ${escapeHtml(found.status)}">${escapeHtml(found.status)}</span>
      </div>
      <h2>${escapeHtml(found.item_name)}</h2>
      ${image}
      <p class="modal-description">${escapeHtml(found.description)}</p>
      <div class="post-meta">
        <span><b>Location:</b> ${escapeHtml(found.location)}</span>
        <span><b>Date:</b> ${escapeHtml(found.item_date)}</span>
        <span><b>Posted by:</b> ${escapeHtml(found.author_name || "Community member")}</span>
      </div>
      <div class="post-actions">
        ${
          canClaim
            ? `<button type="button" class="primary" data-claim="${found.id}">Request Claim</button>`
            : ""
        }
        ${
          canMessage
            ? `<button type="button" class="secondary" data-message-user="${
                found.user_id
              }" data-post-id="${found.id}">Message ${escapeHtml(
                found.author_name || "user"
              )}</button>`
            : ""
        }
        ${
          canMarkClaimed
            ? `<button type="button" class="secondary" data-mark-claimed="${found.id}">Mark as claimed</button>`
            : ""
        }
        ${
          canDelete
            ? `<button type="button" class="secondary" data-delete="${found.id}">Delete post</button>`
            : ""
        }
      </div>
      <div id="modal-comments-${found.id}" class="comments"></div>
    `;
    $("#post-modal-backdrop").classList.remove("hidden");
    await loadComments(postId, `#modal-comments-${postId}`);
  } catch (e) {
    toast(e.message);
  }
}

async function loadPosts() {
  try {
    const params = new URLSearchParams({
      q: $("#search-input")?.value || "",
      from: $("#from-date")?.value || "",
      to: $("#to-date")?.value || "",
      type: $("#type-filter")?.value || ""
    });
    const data = await api(`/api/posts?${params}`);
    const visiblePosts = dedupeById(data.posts || []).filter((p) => p.status !== "rejected");
    postsCache = visiblePosts;
    postPage = 1;
    renderPosts(visiblePosts);

    const myPosts = visiblePosts.filter((p) => Number(p.user_id) === Number(currentUser?.id));
    renderPosts(myPosts.slice(0, 4), "#home-feed", "You haven't submitted any reports yet.");
    if ($("#my-report-count")) $("#my-report-count").textContent = myPosts.length;
    homeFeatureData.posts = visiblePosts;
    updateHomeFeatureDirectory();
  } catch (e) {
    if ($("#feed-message")) $("#feed-message").textContent = e.message;
  }
}

function updateHomeFeatureDirectory() {
  const uid = currentUser ? Number(currentUser.id) : null;
  const allPosts = dedupeById(
    homeFeatureData.posts.length ? homeFeatureData.posts : postsCache
  ).filter((p) => p.status !== "rejected");
  const myPosts = uid ? allPosts.filter((p) => Number(p.user_id) === uid) : [];
  const myClaims = dedupeById(homeFeatureData.claims || []);
  const unreadNotifs = Number(homeFeatureData.unreadNotifications || 0);

  if ($("#my-report-count")) $("#my-report-count").textContent = myPosts.length;
  if ($("#my-claim-count")) $("#my-claim-count").textContent = myClaims.length;
  if ($("#home-unread-count")) $("#home-unread-count").textContent = unreadNotifs;

  const appointments = dedupeById(homeFeatureData.appointments || []);
  const pendingAppointments = appointments.filter(
    (x) => String(x.status).toLowerCase() === "pending"
  ).length;

  const incidents = dedupeById(homeFeatureData.incidents || []);
  const pendingIncidents = incidents.filter(
    (x) => String(x.status).toLowerCase() === "pending"
  ).length;

  const concerns = dedupeById(homeFeatureData.concerns || []);
  const openConcerns = concerns.filter(
    (x) => String(x.status).toLowerCase() !== "resolved"
  ).length;

  const assistanceClaims = dedupeById(homeFeatureData.assistanceClaims || []);
  const pendingAssistance = assistanceClaims.filter((x) =>
    ["pending", "pending_verification", "awaiting_verification"].includes(
      String(x.claim_status || "").toLowerCase()
    )
  ).length;

  const announcements = dedupeById(homeFeatureData.announcements || []);
  const todas = dedupeById(homeFeatureData.todas || []);
  const groups = dedupeById(homeFeatureData.groups || []);

  if ($("#home-feat-feed")) {
    $("#home-feat-feed").textContent = `${myPosts.length} reports · ${myClaims.length} claims · ${unreadNotifs} unread`;
  }
  if ($("#home-feat-appointments")) {
    $("#home-feat-appointments").textContent = `${appointments.length} total · ${pendingAppointments} pending`;
  }
  if ($("#home-feat-incidents")) {
    $("#home-feat-incidents").textContent = `${incidents.length} filed · ${pendingIncidents} pending`;
  }
  if ($("#home-feat-concerns")) {
    $("#home-feat-concerns").textContent = `${concerns.length} submitted · ${openConcerns} open`;
  }
  if ($("#home-feat-assistance")) {
    $("#home-feat-assistance").textContent = `${assistanceClaims.length} claims · ${pendingAssistance} pending`;
  }
  if ($("#home-feat-announcements")) {
    $("#home-feat-announcements").textContent = `${announcements.length} notices posted`;
  }
  if ($("#home-feat-transport")) {
    const availUnits = todas.reduce((sum, t) => sum + (Number(t.available_units) || 0), 0);
    $("#home-feat-transport").textContent = `${todas.length} TODAs · ${availUnits} units available`;
  }
  if ($("#home-feat-groups")) {
    const joinedCount = groups.filter((g) => Number(g.joined) === 1).length;
    $("#home-feat-groups").textContent = `${groups.length} groups · ${joinedCount} joined`;
  }

  if (activeInspectedFeature) {
    renderFeatureInspector(activeInspectedFeature);
  }
}

function renderFeatureInspector(featureKey) {
  const meta = FEATURE_META[featureKey];
  const panel = $("#home-feature-inspector");
  const statsWrap = $("#inspector-stats");
  const lfStatsWrap = $("#lost-found-inspector-stats");
  const recordsWrap = $("#inspector-records");
  if (!meta || !panel || !statsWrap || !recordsWrap) return;

  activeInspectedFeature = featureKey;
  document.querySelectorAll(".feature-row-card").forEach((card) => {
    card.classList.toggle("active", getFeatureKeyFromEl(card) === featureKey);
  });

  if ($("#inspector-eyebrow")) $("#inspector-eyebrow").textContent = meta.eyebrow;
  if ($("#inspector-title")) $("#inspector-title").textContent = meta.title;
  if ($("#inspector-subtitle")) $("#inspector-subtitle").textContent = meta.subtitle;

  const uid = currentUser ? Number(currentUser.id) : null;
  const allPosts = dedupeById(
    homeFeatureData.posts.length ? homeFeatureData.posts : postsCache
  ).filter((p) => p.status !== "rejected");
  const myPosts = uid ? allPosts.filter((p) => Number(p.user_id) === uid) : [];
  const claims = dedupeById(homeFeatureData.claims || []);
  const unreadNotifs = Number(homeFeatureData.unreadNotifications || 0);
  const appointments = dedupeById(homeFeatureData.appointments || []);
  const incidents = dedupeById(homeFeatureData.incidents || []);
  const concerns = dedupeById(homeFeatureData.concerns || []);
  const assistanceClaims = dedupeById(homeFeatureData.assistanceClaims || []);
  const announcements = dedupeById(homeFeatureData.announcements || []);
  const todas = dedupeById(homeFeatureData.todas || []);
  const groups = dedupeById(homeFeatureData.groups || []);

  let stats = [];
  let recordHtml = "";

  if (featureKey === "feed") {
    lfStatsWrap?.classList.remove("hidden");
    statsWrap.classList.add("hidden");
    if ($("#my-report-count")) $("#my-report-count").textContent = myPosts.length;
    if ($("#my-claim-count")) $("#my-claim-count").textContent = claims.length;
    if ($("#home-unread-count")) $("#home-unread-count").textContent = unreadNotifs;
    recordHtml = myPosts.length
      ? myPosts
          .slice(0, 6)
          .map(
            (p) => `
              <article class="inspector-record-card">
                <strong>${escapeHtml(p.item_name)}</strong>
                <p>${escapeHtml(p.item_type)} · ${escapeHtml(p.status)} · ${escapeHtml(p.location)}</p>
                <small>Date: ${escapeHtml(p.item_date || "")}</small>
              </article>
            `
          )
          .join("")
      : `<div class="empty">No Lost & Found reports submitted yet.</div>`;
  } else {
    lfStatsWrap?.classList.add("hidden");
    statsWrap.classList.remove("hidden");

    if (featureKey === "appointments") {
      const pending = appointments.filter((x) => String(x.status).toLowerCase() === "pending").length;
      const approved = appointments.filter((x) =>
        ["approved", "ready", "released", "for_release", "for release", "completed"].includes(
          String(x.status).toLowerCase()
        )
      ).length;
      stats = [
        { label: "Total appointments", value: appointments.length, sub: "Your document & service requests" },
        { label: "Pending approval", value: pending, sub: "Awaiting barangay staff review" },
        { label: "Approved / Ready", value: approved, sub: "Ready or scheduled for pickup" }
      ];
      recordHtml = appointments.length
        ? appointments
            .slice(0, 6)
            .map(
              (a) => `
                <article class="inspector-record-card">
                  <strong>${escapeHtml(a.service_type)}</strong>
                  <p>${escapeHtml(a.purpose || "")}</p>
                  <small>Date: ${escapeHtml(a.appointment_date || "")} at ${escapeHtml(
                a.appointment_time || ""
              )} · Status: ${escapeHtml(a.status || "")}</small>
                  ${
                    a.staff_notes
                      ? `<small><b>Pickup / Notes:</b> ${escapeHtml(a.staff_notes)}</small>`
                      : ""
                  }
                </article>
              `
            )
            .join("")
        : `<div class="empty">No appointment requests yet.</div>`;
    } else if (featureKey === "incidents") {
      const pending = incidents.filter((x) => String(x.status).toLowerCase() === "pending").length;
      const scheduled = incidents.filter(
        (x) => String(x.status).toLowerCase() === "scheduled"
      ).length;
      stats = [
        { label: "Filed incidents", value: incidents.length, sub: "Reports on file" },
        { label: "Pending review", value: pending, sub: "Awaiting schedule or action" },
        { label: "Scheduled", value: scheduled, sub: "Mediation or follow-up set" }
      ];
      recordHtml = incidents.length
        ? incidents
            .slice(0, 6)
            .map(
              (i) => `
                <article class="inspector-record-card">
                  <strong>${escapeHtml(i.other_party_name)}</strong>
                  <p>${escapeHtml(i.description)}</p>
                  <small>Incident: ${escapeHtml(i.incident_date)} · Mediation: ${escapeHtml(
                i.preferred_date
              )} · Status: ${escapeHtml(i.status)}</small>
                </article>
              `
            )
            .join("")
        : `<div class="empty">No incident reports filed yet.</div>`;
    } else if (featureKey === "concerns") {
      const open = concerns.filter((x) => String(x.status).toLowerCase() !== "resolved").length;
      const resolved = concerns.filter(
        (x) => String(x.status).toLowerCase() === "resolved"
      ).length;
      stats = [
        { label: "Submitted concerns", value: concerns.length, sub: "Community tickets" },
        { label: "Open / In progress", value: open, sub: "Being addressed" },
        { label: "Resolved", value: resolved, sub: "Completed items" }
      ];
      recordHtml = concerns.length
        ? concerns
            .slice(0, 6)
            .map(
              (c) => `
                <article class="inspector-record-card">
                  <strong>${escapeHtml(c.title)}</strong>
                  <p>${escapeHtml(c.description)}</p>
                  <small>Location: ${escapeHtml(c.location)} · Status: ${escapeHtml(c.status)}</small>
                </article>
              `
            )
            .join("")
        : `<div class="empty">No community concerns submitted yet.</div>`;
    } else if (featureKey === "assistance") {
      const pending = assistanceClaims.filter((x) =>
        ["pending", "pending_verification", "awaiting_verification"].includes(
          String(x.claim_status || "").toLowerCase()
        )
      ).length;
      const claimed = assistanceClaims.filter((x) =>
        ["claimed", "verified", "approved"].includes(String(x.claim_status || "").toLowerCase())
      ).length;
      stats = [
        { label: "Submitted claims", value: assistanceClaims.length, sub: "Assistance requests" },
        { label: "Pending verification", value: pending, sub: "Awaiting staff check" },
        { label: "Verified / Claimed", value: claimed, sub: "Completed assistance claims" }
      ];
      recordHtml = assistanceClaims.length
        ? assistanceClaims
            .slice(0, 6)
            .map(
              (c) => `
                <article class="inspector-record-card">
                  <strong>${escapeHtml(c.program_name || "Assistance Claim")}</strong>
                  <p>Ref: ${escapeHtml(c.household_reference || "-")} · Status: ${escapeHtml(
                c.claim_status || "pending"
              )}</p>
                  <small>Requested: ${escapeHtml(c.claim_requested_at || c.created_at || "")}</small>
                </article>
              `
            )
            .join("")
        : `<div class="empty">No assistance claims submitted yet.</div>`;
    } else if (featureKey === "announcements") {
      const urgent = announcements.filter((x) => x.priority === "urgent").length;
      stats = [
        { label: "Posted notices", value: announcements.length, sub: "Active barangay updates" },
        { label: "Urgent notices", value: urgent, sub: "High-priority alerts" }
      ];
      recordHtml = announcements.length
        ? announcements
            .slice(0, 6)
            .map(
              (a) => `
                <article class="inspector-record-card">
                  <strong>${escapeHtml(a.title)}</strong>
                  <p>${escapeHtml(a.body)}</p>
                  <small>${escapeHtml(a.category || "General")} · ${escapeHtml(
                a.priority || "normal"
              )}</small>
                </article>
              `
            )
            .join("")
        : `<div class="empty">No announcements posted yet.</div>`;
    } else if (featureKey === "transport") {
      const availUnits = todas.reduce((sum, t) => sum + (Number(t.available_units) || 0), 0);
      const totalUnits = todas.reduce((sum, t) => sum + (Number(t.total_units) || 0), 0);
      stats = [
        { label: "Registered TODAs", value: todas.length, sub: "Local transport groups" },
        { label: "Available units", value: availUnits, sub: "Ready for dispatch" },
        { label: "Total fleet units", value: totalUnits, sub: "Reported fleet size" }
      ];
      recordHtml = todas.length
        ? todas
            .slice(0, 6)
            .map(
              (t) => `
                <article class="inspector-record-card">
                  <strong>${escapeHtml(t.toda_name)}</strong>
                  <p>${escapeHtml(t.available_units)} of ${escapeHtml(
                t.total_units
              )} units available</p>
                  <small>Updated: ${escapeHtml(t.updated_at || "")}</small>
                </article>
              `
            )
            .join("")
        : `<div class="empty">No TODA records available yet.</div>`;
    } else if (featureKey === "groups") {
      const joined = groups.filter((g) => Number(g.joined) === 1).length;
      stats = [
        { label: "Community groups", value: groups.length, sub: "Neighborhood groups" },
        { label: "Joined groups", value: joined, sub: "Your active memberships" }
      ];
      recordHtml = groups.length
        ? groups
            .slice(0, 6)
            .map(
              (g) => `
                <article class="inspector-record-card">
                  <strong>${escapeHtml(g.name)}</strong>
                  <p>${escapeHtml(g.description || "")}</p>
                  <small>${escapeHtml(g.member_count || 0)} members · ${
                Number(g.joined) === 1 ? "Joined" : "Not joined"
              }</small>
                </article>
              `
            )
            .join("")
        : `<div class="empty">No community groups available yet.</div>`;
    }

    statsWrap.innerHTML = stats
      .map(
        (s) => `
          <div class="inspector-stat-card">
            <span>${escapeHtml(s.label)}</span>
            <strong>${escapeHtml(s.value)}</strong>
            <small>${escapeHtml(s.sub)}</small>
          </div>
        `
      )
      .join("");
  }

  recordsWrap.innerHTML = recordHtml;
  panel.classList.remove("hidden");
}

function inspectHomeFeature(featureKey) {
  if (!featureKey || !FEATURE_META[featureKey]) return;
  renderFeatureInspector(featureKey);
  $("#home-feature-inspector")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function loadDashboard() {
  if (!currentUser) return;
  try {
    const [notifs, claimsRes, annRes, apptRes, incRes, conRes, astRes, trRes, grpRes] =
      await Promise.all([
        api("/api/notifications"),
        api("/api/claims"),
        api("/api/announcements").catch(() => ({ announcements: [] })),
        api("/api/appointments").catch(() => ({ appointments: [] })),
        api("/api/incidents").catch(() => ({ reports: [] })),
        api("/api/concerns").catch(() => ({ concerns: [] })),
        api("/api/assistance/my-claims").catch(() => ({ claims: [] })),
        api("/api/transport").catch(() => ({ todas: [] })),
        api("/api/groups").catch(() => ({ groups: [] }))
      ]);

    const unreadCount = (notifs.notifications || []).filter((n) => !n.is_read).length;
    homeFeatureData.claims = dedupeById(claimsRes.claims || []);
    homeFeatureData.unreadNotifications = unreadCount;
    homeFeatureData.announcements = dedupeById(annRes.announcements || []);
    homeFeatureData.appointments = dedupeById(apptRes.appointments || []);
    homeFeatureData.incidents = dedupeById(incRes.reports || []);
    homeFeatureData.concerns = dedupeById(conRes.concerns || []);
    homeFeatureData.assistanceClaims = dedupeById(astRes.claims || []);
    homeFeatureData.todas = dedupeById(trRes.todas || []);
    homeFeatureData.groups = dedupeById(grpRes.groups || []);

    if ($("#home-announcements-list")) {
      const topNotices = homeFeatureData.announcements.slice(0, 3);
      $("#home-announcements-list").innerHTML = topNotices.length
        ? topNotices
            .map(
              (a) => `
                <article class="post-card announcement-feed-card ${a.emergency_type ? "emergency-announcement" : ""} ${a.severity === "Critical" ? "emergency-critical" : ""}">
                  <div class="post-top">
                    <span class="pill ${escapeHtml(a.priority || "normal")}">${escapeHtml(
                a.priority || "normal"
              )}</span>
                    <span class="muted">${escapeHtml(a.category || "General")}</span>
                  </div>
                  <h3>${escapeHtml(a.title)}</h3>
                  <p>${escapeHtml(a.body)}</p>
                </article>
              `
            )
            .join("")
        : `<div class="empty">No barangay announcements posted yet.</div>`;
    }

    updateHomeFeatureDirectory();
    if (currentUser.role === "admin") {
      await loadAdminAnalytics();
    }
  } catch (e) {
    toast(e.message);
  }
}

function renderBarChart(containerId, items, options = {}) {
  const el = $(containerId);
  if (!el) return;
  const {
    labelKey = "label",
    valueKey = "value",
    subKey = null,
    gradient = "linear-gradient(90deg, #2563eb 0%, #38bdf8 100%)",
    targetView = null
  } = options;

  if (!items || !items.length) {
    el.innerHTML = `<div class="empty">No data recorded yet.</div>`;
    return;
  }

  const totalSum = items.reduce((acc, item) => acc + (Number(item[valueKey]) || 0), 0);
  const max = Math.max(...items.map((i) => Number(i[valueKey]) || 0), 1);

  el.innerHTML = items
    .map((item) => {
      const val = Number(item[valueKey]) || 0;
      const pct = val > 0 ? Math.max(6, Math.round((val / max) * 100)) : 0;
      const share = totalSum > 0 ? Math.round((val / totalSum) * 100) : 0;
      const subText = subKey && item[subKey] ? ` · ${escapeHtml(item[subKey])}` : "";
      const jumpView = item.view || targetView;
      const clickableAttr = jumpView
        ? ` role="button" tabindex="0" data-analytics-jump="${escapeHtml(jumpView)}" title="Open ${escapeHtml(jumpView)}"`
        : "";

      return `
        <div class="analytics-bar-item${jumpView ? " is-clickable" : ""}"${clickableAttr}>
          <div class="analytics-bar-meta">
            <span class="analytics-bar-label">${escapeHtml(item[labelKey])}<small>${subText}</small></span>
            <span class="analytics-bar-metric">
              <strong>${val}</strong>
              <em>${share}%</em>
            </span>
          </div>
          <div class="analytics-bar-track">
            <div class="analytics-bar-fill" style="width:${pct}%; background:${gradient};"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

async function loadAdminAnalytics() {
  if (!currentUser || currentUser.role !== "admin") return;
  try {
    const d = await api("/api/admin/analytics");
    latestAdminAnalytics = d;

    const kpis = [
      { label: "Residents", value: d.residents, tone: "blue", view: "users", hint: "Registered residents" },
      { label: "Approved Staff", value: d.staff, tone: "indigo", view: "staff", hint: "Active barangay staff" },
      { label: "Pending Staff Req.", value: d.pendingStaffRequests || 0, tone: "amber", view: "staff", hint: "Awaiting approval" },
      { label: "Pending Documents", value: d.pendingDocuments, tone: "amber", view: "appointments", hint: "Service requests" },
      { label: "Unresolved Concerns", value: d.unresolvedConcerns, tone: "rose", view: "concerns", hint: "Open tickets" },
      { label: "Pending Incidents", value: d.pendingIncidents, tone: "rose", view: "incidents", hint: "Mediation queue" },
      { label: "Pending Posts", value: d.pendingPosts, tone: "amber", view: "feed", hint: "Moderation queue" },
      { label: "Total Posts", value: d.totalPosts, tone: "cyan", view: "feed", hint: `${d.postsByType?.lost || 0} lost · ${d.postsByType?.found || 0} found` },
      { label: "Claim Requests", value: d.claimRequests || 0, tone: "emerald", view: "account", hint: `${d.pendingClaims || 0} pending` },
      { label: "Ayuda Beneficiaries", value: d.assistanceStats?.totalBeneficiaries || 0, tone: "emerald", view: "assistance", hint: `${d.assistanceStats?.claimed || 0} claimed` },
      { label: "TODA Units Ready", value: `${d.todaAvailable || 0}/${d.todaTotal || 0}`, tone: "cyan", view: "transport", hint: `${d.todas || 0} TODA groups` },
      { label: "Active Staff Shifts", value: d.activeStaffShifts || 0, tone: "indigo", view: "staff", hint: `${d.conversations || 0} chats · ${d.groups || 0} groups` }
    ];

    if ($("#admin-analytics-cards")) {
      $("#admin-analytics-cards").innerHTML = kpis
        .map(
          (c) => `
            <button type="button" class="analytics-kpi-card tone-${escapeHtml(c.tone)}" data-analytics-jump="${escapeHtml(c.view)}">
              <span class="analytics-kpi-label">${escapeHtml(c.label)}</span>
              <strong class="analytics-kpi-value">${escapeHtml(c.value)}</strong>
              <small class="analytics-kpi-hint">${escapeHtml(c.hint)}</small>
            </button>
          `
        )
        .join("");
    }

    renderBarChart(
      "#registration-chart",
      (d.monthlyRegistrations || []).map((r) => ({ label: r.month, value: r.total })),
      {
        gradient: "linear-gradient(90deg, #1d4ed8 0%, #3b82f6 60%, #60a5fa 100%)",
        targetView: "users"
      }
    );

    renderBarChart(
      "#activity-chart",
      [
        { label: "Appointments", value: d.appointments || 0, view: "appointments" },
        { label: "Concerns", value: d.concerns || 0, view: "concerns" },
        { label: "Incidents", value: d.incidents || 0, view: "incidents" },
        { label: "Lost & Found Posts", value: d.totalPosts || 0, view: "feed" },
        { label: "Announcements", value: d.announcements || 0, view: "announcements" },
        { label: "Claim Requests", value: d.claimRequests || 0, view: "account" },
        { label: "Conversations", value: d.conversations || 0, view: "messages" },
        { label: "Community Groups", value: d.groups || 0, view: "groups" }
      ],
      {
        gradient: "linear-gradient(90deg, #0284c7 0%, #06b6d4 100%)"
      }
    );

    renderBarChart(
      "#posts-breakdown-chart",
      [
        { label: "Pending Review", value: d.postsByStatus?.pending || 0 },
        { label: "Approved", value: d.postsByStatus?.approved || 0 },
        { label: "Resolved / Claimed", value: d.postsByStatus?.resolved || 0 },
        { label: "Rejected", value: d.postsByStatus?.rejected || 0 }
      ],
      {
        gradient: "linear-gradient(90deg, #0d9488 0%, #2dd4bf 100%)",
        targetView: "feed"
      }
    );

    renderBarChart(
      "#services-breakdown-chart",
      [
        { label: "Pending Docs", value: d.appointmentsByStatus?.pending || 0 },
        { label: "Approved / Ready", value: d.appointmentsByStatus?.approved || 0 },
        { label: "Completed / Released", value: d.appointmentsByStatus?.completed || 0 },
        { label: "Ayuda Claimed", value: d.assistanceStats?.claimed || 0 },
        { label: "Ayuda Identity Pending", value: d.assistanceStats?.pendingVerification || 0 },
        { label: "Ayuda Verified Stubs", value: d.assistanceStats?.verified || 0 }
      ],
      {
        gradient: "linear-gradient(90deg, #4f46e5 0%, #818cf8 100%)",
        targetView: "appointments"
      }
    );
  } catch (e) {
    toast(e.message);
  }
}

async function loadComments(postId, targetSelector = null) {
  try {
    const { comments } = await api(`/api/posts/${postId}/comments`);
    const container = targetSelector ? $(targetSelector) : $(`#modal-comments-${postId}`);
    if (!container) return;

    const byParent = new Map();
    (comments || []).forEach((c) => {
      const k = c.parent_comment_id || 0;
      if (!byParent.has(k)) byParent.set(k, []);
      byParent.get(k).push(c);
    });

    const renderThread = (parentId = 0, isReply = false) =>
      (byParent.get(parentId) || [])
        .map(
          (c) => `
            <div class="${isReply ? "reply-comment" : "comment"}">
              <strong>${escapeHtml(c.full_name)}</strong>
              <p>${escapeHtml(c.message)}</p>
              <button type="button" class="text-button" data-reply="${c.id}">Reply</button>
              <form class="reply-form hidden" data-comment-form="${postId}" data-parent-id="${c.id}">
                <input type="text" name="message" placeholder="Write a reply..." required>
                <button type="submit" class="secondary">Reply</button>
              </form>
              ${renderThread(c.id, true)}
            </div>
          `
        )
        .join("");

    container.innerHTML = `
      ${renderThread(0)}
      <form class="comment-form" data-comment-form="${postId}">
        <input type="text" name="message" placeholder="Write a comment..." required>
        <button type="submit" class="primary">Post</button>
      </form>
    `;
  } catch (e) {
    toast(e.message);
  }
}

function setSelectedPostImage(file, previewUrl = null) {
  if (selectedImageUrl && selectedImageUrl.startsWith("blob:")) {
    URL.revokeObjectURL(selectedImageUrl);
  }
  if (file) {
    selectedImageFile = file;
    selectedImageUrl = previewUrl || URL.createObjectURL(file);
    if ($("#image-preview")) $("#image-preview").src = selectedImageUrl;
    $("#image-preview-wrap")?.classList.remove("hidden");
  } else {
    selectedImageFile = null;
    selectedImageUrl = null;
    if ($("#gallery-image")) $("#gallery-image").value = "";
    if ($("#camera-image")) $("#camera-image").value = "";
    if ($("#image-preview")) $("#image-preview").src = "";
    $("#image-preview-wrap")?.classList.add("hidden");
  }
}

function togglePostForm(forceOpen = null) {
  const panel = $("#post-form-panel");
  if (!panel) return;
  const shouldOpen = forceOpen === null ? panel.classList.contains("hidden") : Boolean(forceOpen);
  panel.classList.toggle("hidden", !shouldOpen);
  if (shouldOpen) {
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    panel.querySelector('select[name="item_type"]')?.focus();
  }
}

function resetPostForm() {
  const form = $("#post-form");
  if (!form) return;
  form.reset();
  setSelectedPostImage(null);
  if ($("#post-message")) $("#post-message").textContent = "";
}

$("#gallery-image")?.addEventListener("change", (e) => {
  const file = e.target.files?.[0] || null;
  if (file) {
    if ($("#camera-image")) $("#camera-image").value = "";
    setSelectedPostImage(file);
  } else if (!selectedImageFile) {
    setSelectedPostImage(null);
  }
});

$("#camera-image")?.addEventListener("change", (e) => {
  const file = e.target.files?.[0] || null;
  if (file) {
    if ($("#gallery-image")) $("#gallery-image").value = "";
    setSelectedPostImage(file);
  } else if (!selectedImageFile) {
    setSelectedPostImage(null);
  }
});

$("#remove-image")?.addEventListener("click", () => setSelectedPostImage(null));

$("#post-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const formData = new FormData(e.target);
    if (selectedImageFile) formData.set("image", selectedImageFile);
    const r = await api("/api/posts", { method: "POST", body: formData });
    if ($("#post-message")) $("#post-message").textContent = r.message;
    resetPostForm();
    togglePostForm(false);
    await loadPosts();
    if (currentUser?.role === "admin") await loadAdmin();
    toast(r.message);
  } catch (err) {
    if ($("#post-message")) $("#post-message").textContent = err.message;
    toast(err.message);
  }
});

$("#apply-filters")?.addEventListener("click", loadPosts);
$("#search-input")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") loadPosts();
});

$("#undo-button")?.addEventListener("click", async () => {
  try {
    const r = await api("/api/undo-delete", { method: "POST" });
    toast(r.message);
    await loadPosts();
    if (currentUser?.role === "admin") await loadAdmin();
  } catch (err) {
    toast(err.message);
  }
});

function formatMessageTime(ts) {
  if (!ts) return "";
  const d = new Date(String(ts).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatMessageDay(ts) {
  if (!ts) return "";
  const d = new Date(String(ts).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today - msgDay) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

async function loadConversations() {
  if (!currentUser) return;
  try {
    const { conversations } = await api(`/api/conversations?box=${currentBox}`);
    const otherBox = currentBox === "chats" ? "requests" : "chats";
    const otherRes = await api(`/api/conversations?box=${otherBox}`);

    const reqList = currentBox === "requests" ? conversations : otherRes.conversations;
    const reqBadge = $("#request-count");
    if (reqBadge) {
      reqBadge.textContent = reqList.length;
      reqBadge.classList.toggle("hidden", reqList.length === 0);
    }

    const allConvos = [...(conversations || []), ...(otherRes.conversations || [])];
    const uniqueConvos = Array.from(new Map(allConvos.map((c) => [c.id, c])).values());
    const unreadChats = uniqueConvos.filter((c) => Number(c.unread_count || 0) > 0).length;

    const msgBadge = $("#message-count");
    if (msgBadge) {
      msgBadge.textContent = unreadChats;
      msgBadge.classList.toggle("hidden", unreadChats === 0);
    }

    const q = messageSearchQuery.trim().toLowerCase();
    const filtered = (conversations || []).filter((c) => {
      const matchesTab = currentTab !== "unread" || Number(c.unread_count || 0) > 0;
      const matchesQuery =
        !q ||
        (c.other_user_name || "").toLowerCase().includes(q) ||
        (c.item_name || "").toLowerCase().includes(q) ||
        (c.last_message || "").toLowerCase().includes(q);
      return matchesTab && matchesQuery;
    });

    const listEl = $("#conversations-list");
    if (!listEl) return;

    if (!filtered.length) {
      listEl.innerHTML = `<div class="empty">${
        currentBox === "requests" ? "No message requests." : "No conversations yet."
      }</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((c) => {
        const active = Number(c.id) === Number(activeConversationId) ? "active" : "";
        const unread = Number(c.unread_count || 0);
        return `
          <div class="conversation-card ${active}">
            <button type="button" class="conversation-open" data-open-convo="${c.id}">
              ${userAvatarSvg(16)}
              <div class="conversation-meta">
                <div class="conversation-top">
                  <strong>${escapeHtml(c.other_user_name || "User")}</strong>
                  ${unread ? `<span class="badge">${unread}</span>` : ""}
                </div>
                <small>${escapeHtml(c.last_message || c.item_name || "Direct message")}</small>
              </div>
            </button>
            <button type="button" class="conv-delete-btn" data-delete-user="${
              c.other_user_id
            }" data-user-name="${escapeHtml(
          c.other_user_name || "User"
        )}" title="Delete all conversations with this user">×</button>
          </div>
        `;
      })
      .join("");
  } catch (e) {
    toast(e.message);
  }
}

function renderConversationDetails(convo) {
  const detailsEl = $("#conversation-details");
  if (!detailsEl) return;
  if (!convo) {
    detailsEl.innerHTML = `<div class="empty">Select a conversation to view item details.</div>`;
    return;
  }

  const thumb = convo.item_image_url
    ? `<img class="detail-thumb" src="${escapeHtml(convo.item_image_url)}" alt="${escapeHtml(
        convo.item_name || "Item"
      )}">`
    : "";

  detailsEl.innerHTML = `
    <div class="detail-card">
      <div class="detail-header">
        <div>
          <h4>${escapeHtml(convo.item_name || "Direct Message")}</h4>
          <span class="pill ${escapeHtml(convo.item_type || "lost")}">${escapeHtml(
    convo.item_type || "chat"
  )}</span>
        </div>
        ${thumb}
      </div>
      <div class="detail-rows">
        <div><span>Contact</span><strong>${escapeHtml(convo.other_user_name || "User")}</strong></div>
        <div><span>Location</span><strong>${escapeHtml(convo.location || "Barangay")}</strong></div>
        <div><span>Status</span><strong>${escapeHtml(
          convo.post_status || convo.status || "active"
        )}</strong></div>
      </div>
    </div>
  `;
}

async function openConversation(conversationId) {
  try {
    activeConversationId = Number(conversationId);
    const data = await api(`/api/conversations/${activeConversationId}/messages`);
    const convo = data.conversation;
    const messages = data.messages || [];

    renderConversationDetails(convo);

    const headerEl = $("#thread-header");
    if (headerEl) {
      const canRespond =
        convo.status === "pending" && Number(convo.requester_id) !== Number(currentUser?.id);
      headerEl.innerHTML = `
        <div class="thread-user">
          ${userAvatarSvg(18)}
          <div>
            <strong>${escapeHtml(convo.other_user_name || "Conversation")}</strong>
            <small>${escapeHtml(
              convo.item_name ? `Re: ${convo.item_name}` : "Direct message"
            )}</small>
          </div>
        </div>
        ${
          canRespond
            ? `<div class="header-actions">
                <button type="button" class="approve" data-respond-convo="${convo.id}" data-action="accept">Accept</button>
                <button type="button" class="reject" data-respond-convo="${convo.id}" data-action="decline">Decline</button>
              </div>`
            : ""
        }
      `;
    }

    const threadEl = $("#messages-thread");
    if (threadEl) {
      let lastDay = "";
      threadEl.innerHTML = messages.length
        ? messages
            .map((m) => {
              const mine = Number(m.sender_id) === Number(currentUser?.id);
              const day = formatMessageDay(m.created_at);
              const divider =
                day && day !== lastDay
                  ? `<div class="day-divider">${escapeHtml(day)}</div>`
                  : "";
              if (day) lastDay = day;
              return `${divider}<div class="message-bubble ${mine ? "mine" : "theirs"}">
                <p>${escapeHtml(m.body)}</p>
                <small>${escapeHtml(formatMessageTime(m.created_at))}</small>
              </div>`;
            })
            .join("")
        : `<div class="empty">No messages yet. Start the conversation below.</div>`;
      threadEl.scrollTop = threadEl.scrollHeight;
    }

    const composer = $("#message-form");
    if (composer) {
      composer.classList.toggle("hidden", convo.status === "declined");
    }

    await loadConversations();
  } catch (e) {
    toast(e.message);
  }
}

$("#message-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeConversationId || isSendingMessage) return;
  const input = e.target.querySelector('input[name="body"]');
  const body = (input?.value || "").trim();
  if (!body) return;

  isSendingMessage = true;
  try {
    await api(`/api/conversations/${activeConversationId}/messages`, {
      method: "POST",
      body: JSON.stringify({ body })
    });
    if (input) input.value = "";
    sentTimestamps.set(activeConversationId, Date.now());
    await openConversation(activeConversationId);
  } catch (err) {
    toast(err.message);
  } finally {
    isSendingMessage = false;
  }
});

$("#tab-chats")?.addEventListener("click", () => {
  currentBox = "chats";
  $("#tab-chats")?.classList.replace("secondary", "primary");
  $("#tab-requests")?.classList.replace("primary", "secondary");
  loadConversations();
});

$("#tab-requests")?.addEventListener("click", () => {
  currentBox = "requests";
  $("#tab-requests")?.classList.replace("secondary", "primary");
  $("#tab-chats")?.classList.replace("primary", "secondary");
  loadConversations();
});

document.querySelectorAll("[data-chat-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    currentTab = btn.dataset.chatFilter || "all";
    document.querySelectorAll("[data-chat-filter]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    loadConversations();
  });
});

$("#search-messages")?.addEventListener("input", (e) => {
  messageSearchQuery = e.target.value || "";
  syncSearchClearButton();
  loadConversations();
});

$("#clear-search-messages")?.addEventListener("click", () => {
  messageSearchQuery = "";
  syncSearchClearButton();
  loadConversations();
});

async function loadNotifications(markRead = false) {
  if (!currentUser) return;
  try {
    const { notifications } = await api("/api/notifications");
    const unread = (notifications || []).filter((n) => !n.is_read).length;
    homeFeatureData.unreadNotifications = unread;
    updateHomeFeatureDirectory();

    const badge = $("#notification-count");
    if (badge) {
      badge.textContent = unread;
      badge.classList.toggle("hidden", unread === 0);
    }

    const listEl = $("#notifications-list");
    if (!listEl) return;

    listEl.innerHTML = (notifications || []).length
      ? notifications
          .map(
            (n) => `
              <div class="notification ${n.is_read ? "" : "unread"}">
                <button type="button" class="notification-open" data-open-notif="${
                  n.id
                }" data-link="${escapeHtml(n.link || "feed")}">
                  <strong>${escapeHtml(n.title)}</strong>
                  <span>${escapeHtml(n.message)}</span>
                </button>
                <div class="header-actions">
                  ${
                    n.is_read
                      ? `<button type="button" class="secondary" data-mark-unread="${n.id}">Mark unread</button>`
                      : `<button type="button" class="secondary" data-mark-read="${n.id}">Mark read</button>`
                  }
                  <button type="button" class="secondary" data-delete-notif="${n.id}">Delete</button>
                </div>
              </div>
            `
          )
          .join("")
      : `<div class="empty">No notifications yet.</div>`;

    if (markRead && unread > 0) {
      await api("/api/notifications/read-all", { method: "POST" });
    }
  } catch (e) {
    toast(e.message);
  }
}

$("#read-all")?.addEventListener("click", async () => {
  await api("/api/notifications/read-all", { method: "POST" });
  loadNotifications();
});

// Refresh notification badges and the notification list while the app is open.
setInterval(() => {
  if (currentUser) loadNotifications();
}, 30000);

async function loadClaims() {
  if (!currentUser) return;
  try {
    const { claims } = await api("/api/claims");
    homeFeatureData.claims = dedupeById(claims || []);
    updateHomeFeatureDirectory();

    if ($("#account-summary")) {
      $("#account-summary").textContent = `${currentUser.fullName} · ${
        currentUser.email || "No email set"
      }`;
    }
    if ($("#email-form") && currentUser.email) {
      $("#email-form").elements.email.value = currentUser.email;
    }

    const listEl = $("#claims-list");
    if (!listEl) return;

    listEl.innerHTML = homeFeatureData.claims.length
      ? homeFeatureData.claims
          .map((c) => {
            const isOwner = Number(c.owner_id) === Number(currentUser.id);
            const isPending = c.status === "pending";
            return `
              <div class="claim-row">
                <div>
                  <strong>${escapeHtml(c.item_name)}</strong>
                  <p class="muted">${escapeHtml(c.message)}</p>
                  <small class="muted">
                    ${
                      isOwner
                        ? `From ${escapeHtml(c.requester_name)}`
                        : `To ${escapeHtml(c.owner_name)}`
                    } · Status: ${escapeHtml(c.status)}
                  </small>
                </div>
                <div class="header-actions">
                  ${
                    isOwner && isPending
                      ? `<button type="button" class="approve" data-claim-decision="${c.id}" data-decision="approved">Approve</button>
                         <button type="button" class="reject" data-claim-decision="${c.id}" data-decision="rejected">Reject</button>`
                      : ""
                  }
                  <button type="button" class="secondary" data-delete-claim="${c.id}">Delete</button>
                </div>
              </div>
            `;
          })
          .join("")
      : `<div class="empty">No claim requests yet.</div>`;
  } catch (e) {
    toast(e.message);
  }
}

$("#email-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const r = await api("/api/account/email", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(e.target)))
    });
    toast(r.message);
    if (currentUser) currentUser.email = e.target.elements.email.value;
    loadClaims();
  } catch (err) {
    toast(err.message);
  }
});

$("#change-password-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const r = await api("/api/password/change", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(e.target)))
    });
    e.target.reset();
    toast(r.message);
  } catch (err) {
    toast(err.message);
  }
});

async function loadAdmin() {
  if (!currentUser || currentUser.role !== "admin") return;
  try {
    const [stats, q] = await Promise.all([api("/api/admin/stats"), api("/api/admin/queue")]);
    if ($("#moderation-stats")) {
      $("#moderation-stats").innerHTML = [
        ["Pending", stats.pending],
        ["Approved", stats.approved],
        ["Rejected", stats.rejected],
        ["Resolved", stats.resolved],
        ["Users", stats.users]
      ]
        .map(
          ([label, val]) =>
            `<div class="stat"><span>${escapeHtml(label)}</span><strong>${escapeHtml(
              val
            )}</strong></div>`
        )
        .join("");
    }

    const queueList = $("#queue-list");
    const uniqueQueue = dedupeById(q.queue || []);
    if (queueList) {
      queueList.innerHTML = uniqueQueue.length
        ? uniqueQueue
            .map(
              (p) => `
                <div class="queue-item">
                  <div>
                    <strong>${escapeHtml(p.item_name)}</strong>
                    <span class="pill ${escapeHtml(p.item_type)}">${escapeHtml(p.item_type)}</span>
                    <p class="muted">${escapeHtml(p.description)}</p>
                    <small class="muted">By ${escapeHtml(p.author_name)} · ${escapeHtml(
                p.location
              )} · ${escapeHtml(p.item_date)}</small>
                  </div>
                  <div class="queue-actions">
                    <button type="button" class="approve" data-decision="approved" data-id="${
                      p.id
                    }">Approve</button>
                    <button type="button" class="reject" data-decision="rejected" data-id="${
                      p.id
                    }">Reject</button>
                  </div>
                </div>
              `
            )
            .join("")
        : `<div class="empty">Moderation queue is clear.</div>`;
    }
  } catch (e) {
    toast(e.message);
  }
}

$("#refresh-admin")?.addEventListener("click", loadAdmin);

$("#undo-admin-decision")?.addEventListener("click", async () => {
  try {
    const r = await api("/api/admin/undo-decision", { method: "POST" });
    toast(r.message);
    await loadAdmin();
    await loadPosts();
  } catch (err) {
    toast(err.message);
  }
});

function formatUserTimestamp(value) {
  if (!value) return "Never";
  const d = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function renderUsersSection(title, users, emptyLabel) {
  const rowsHtml = (users || []).length
    ? users
        .map((u) => {
          const isAdminRow = u.role === "admin";
          const isStaffRow = u.role === "staff";
          const roleLabel = isAdminRow
            ? "Administrator"
            : isStaffRow
            ? "Barangay Staff"
            : "Resident";
          const rolePillClass = isAdminRow ? "approved" : isStaffRow ? "found" : "pending";
          const displayName = u.fullName || u.full_name || "User";
          const actionCell = isAdminRow
            ? `<span class="muted">Protected Admin</span>`
            : isStaffRow
            ? `<button type="button" class="secondary" data-deactivate-staff="${u.id}">Deactivate Staff</button>`
            : `<button type="button" class="secondary" data-deactivate-user="${
                u.id
              }" data-user-name="${escapeHtml(displayName)}">Deactivate</button>`;

          return `
            <tr>
              <td><strong>${escapeHtml(displayName)}</strong></td>
              <td><span class="pill ${rolePillClass}">${escapeHtml(roleLabel)}</span></td>
              <td>${escapeHtml(formatUserTimestamp(u.created_at))}</td>
              <td>${escapeHtml(formatUserTimestamp(u.last_login_at))}</td>
              <td>${actionCell}</td>
            </tr>
          `;
        })
        .join("")
    : `<tr><td colspan="5" class="muted">${escapeHtml(emptyLabel)}</td></tr>`;

  return `
    <section class="users-section-block">
      <div class="users-section-header">
        <h3 class="users-section-title">${escapeHtml(title)}</h3>
        <span class="users-count-pill">${(users || []).length}</span>
      </div>
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th>User Name</th>
              <th>Role</th>
              <th>Registered</th>
              <th>Last Login</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>
  `;
}

function renderUsersList(users) {
  const container = $("#users-list");
  if (!container) return;
  if (!currentUser || currentUser.role !== "admin") {
    container.innerHTML = "";
    return;
  }

  const q = ($("#users-search-input")?.value || "").trim().toLowerCase();
  const filtered = dedupeById(users || []).filter(
    (u) => !q || String(u.fullName || u.full_name || "").toLowerCase().includes(q)
  );
  const staffUsers = filtered.filter((u) => u.role === "staff" || u.role === "admin");
  const residentUsers = filtered.filter((u) => u.role !== "staff" && u.role !== "admin");

  if (userRoleFilter === "staff") {
    container.innerHTML = renderUsersSection(
      "Barangay Staff & Administrators",
      staffUsers,
      q ? "No matching staff accounts found." : "No barangay staff accounts registered yet."
    );
    return;
  }

  if (userRoleFilter === "resident") {
    container.innerHTML = renderUsersSection(
      "Registered Residents",
      residentUsers,
      q ? "No matching resident accounts found." : "No resident accounts registered yet."
    );
    return;
  }

  container.innerHTML =
    renderUsersSection(
      "Barangay Staff & Administrators",
      staffUsers,
      q ? "No matching staff accounts found." : "No barangay staff accounts registered yet."
    ) +
    renderUsersSection(
      "Registered Residents",
      residentUsers,
      q ? "No matching resident accounts found." : "No resident accounts registered yet."
    );
}

async function loadUsers() {
  if (!currentUser || currentUser.role !== "admin") {
    usersCache = [];
    renderUsersList([]);
    return;
  }
  try {
    const data = await api("/api/users");
    usersCache = dedupeById(data.users || []);
    renderUsersList(usersCache);
  } catch (e) {
    toast(e.message);
  }
}

$("#users-search-input")?.addEventListener("input", () => renderUsersList(usersCache));
$("#refresh-users")?.addEventListener("click", loadUsers);

document.querySelectorAll("[data-user-role-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    userRoleFilter = btn.dataset.userRoleFilter || "all";
    document.querySelectorAll("[data-user-role-filter]").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    renderUsersList(usersCache);
  });
});

function formatTime12Hour(timeStr) {
  if (!timeStr) return "";
  const [hStr, mStr] = String(timeStr).split(":");
  const h = Number(hStr);
  if (Number.isNaN(h)) return String(timeStr);
  const suffix = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 || 12;
  return `${hour12}:${mStr || "00"} ${suffix}`;
}

function resetScheduleForm() {
  const form = $("#staff-schedule-form");
  if (!form) return;
  form.reset();
  if ($("#schedule-id-input")) $("#schedule-id-input").value = "";
  if ($("#schedule-form-heading"))
    $("#schedule-form-heading").textContent = "Add / Update Duty Schedule";
  if ($("#save-schedule-btn")) $("#save-schedule-btn").textContent = "Save schedule";
  $("#cancel-edit-schedule")?.classList.add("hidden");
}

function startEditSchedule(scheduleId) {
  const shift = staffSchedulesCache.find((s) => Number(s.id) === Number(scheduleId));
  if (!shift) return;
  if ($("#schedule-id-input")) $("#schedule-id-input").value = shift.id;
  const form = $("#staff-schedule-form");
  if (form) {
    form.elements.work_date.value = shift.work_date || "";
    form.elements.start_time.value = shift.start_time || "";
    form.elements.end_time.value = shift.end_time || "";
    form.elements.note.value = shift.note || "";
    form.elements.status.value = shift.status || "available";
  }
  if ($("#schedule-form-heading")) $("#schedule-form-heading").textContent = "Edit Duty Schedule";
  if ($("#save-schedule-btn")) $("#save-schedule-btn").textContent = "Update schedule";
  $("#cancel-edit-schedule")?.classList.remove("hidden");
  form?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function syncAppointmentsTableHeader() {
  const table = $("#appointments-table");
  if (!table) return;
  const theadRow = table.querySelector("thead tr");
  if (!theadRow) return;
  theadRow.innerHTML = `
    <th>Document & Details</th>
    <th>Purpose</th>
    <th>Submitted</th>
    <th>Status & Schedule</th>
    <th>Approval & Actions</th>
  `;
}

function renderAppointmentsTable(appointments, canManage) {
  syncAppointmentsTableHeader();
  const tbody = $("#appointments-tbody");
  if (!tbody) return;
  const uniqueAppts = dedupeById(appointments || []);

  if (!uniqueAppts.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted">No appointment requests yet.</td></tr>`;
    return;
  }

  const statusOptions = [
    ["pending", "Pending"],
    ["approved", "Approved"],
    ["for_release", "For Release"],
    ["completed", "Completed"],
    ["cancelled", "Cancelled"]
  ];

  tbody.innerHTML = uniqueAppts
    .map((a) => {
      const isOwner = Number(a.user_id) === Number(currentUser?.id);
      const statusVal = String(a.status || "pending")
        .toLowerCase()
        .replace(/\s+/g, "_");
      const canCancel =
        (isOwner || currentUser?.role === "admin") &&
        ["pending", "approved", "for_release", "ready"].includes(statusVal);

      const residentName = a.full_name || a.resident_name || "Resident";
      const docType = a.service_type || a.document_type || "Barangay Clearance";
      const contactVal = a.contact_number || a.contact || "N/A";
      const addressVal = a.address || a.purok || "Barangay Resident";
      const submittedText =
        a.created_at ||
        a.date_requested ||
        `${a.appointment_date || ""} ${
          formatTime12Hour(a.appointment_time) || a.appointment_time || ""
        }`.trim() ||
        "-";

      const scheduleCell = `
        <div class="appt-schedule-stack">
          <span class="pill ${escapeHtml(statusVal.replace(/_/g, "-"))}">${escapeHtml(
        String(a.status || "PENDING").replace(/_/g, " ").toUpperCase()
      )}</span>
          ${
            a.appointment_date
              ? `<div class="meta-line"><b>Booked:</b> ${escapeHtml(
                  a.appointment_date
                )} ${escapeHtml(
                  formatTime12Hour(a.appointment_time) || a.appointment_time || ""
                )}</div>`
              : ""
          }
          ${
            a.release_date
              ? `<div class="meta-line"><b>Release:</b> ${escapeHtml(
                  a.release_date
                )} ${escapeHtml(formatTime12Hour(a.release_time) || a.release_time || "")}</div>`
              : ""
          }
          ${
            a.pickup_location
              ? `<div class="meta-line"><b>Pickup:</b> ${escapeHtml(a.pickup_location)}</div>`
              : ""
          }
        </div>
      `;

      const actionsCell = `
        <div class="appt-actions-stack">
          ${
            canManage
              ? `<select class="table-control" data-appt-status="${a.id}" aria-label="Status">
                  ${statusOptions
                    .map(
                      ([val, label]) =>
                        `<option value="${val}" ${
                          statusVal === val ||
                          statusVal === label.toLowerCase().replace(/\s+/g, "_")
                            ? "selected"
                            : ""
                        }>${label}</option>`
                    )
                    .join("")}
                </select>
                <div class="table-inline-inputs">
                  <input type="date" class="table-control" value="${escapeHtml(
                    a.release_date || ""
                  )}" data-appt-release-date="${a.id}" aria-label="Release Date" />
                  <input type="time" class="table-control" value="${escapeHtml(
                    a.release_time || ""
                  )}" data-appt-release-time="${a.id}" aria-label="Release Time" />
                </div>
                <input type="text" class="table-control" value="${escapeHtml(
                  a.pickup_location || "Barangay Hall"
                )}" data-appt-pickup="${a.id}" aria-label="Pickup Location" />
                <input type="text" class="table-control" placeholder="Staff / pickup note..." value="${escapeHtml(
                  a.staff_notes || ""
                )}" data-appt-note="${a.id}" aria-label="Staff note" />
                <div class="table-btn-row">
                  <button type="button" class="primary table-btn-update" data-save-appt="${
                    a.id
                  }">Update</button>
                  ${
                    canCancel
                      ? `<button type="button" class="reject table-btn-cancel" data-cancel-appt="${a.id}">Cancel</button>`
                      : ""
                  }
                </div>`
              : `<div class="meta-line">${escapeHtml(
                  a.staff_notes || "No staff notes yet."
                )}</div>
                 ${
                   canCancel
                     ? `<div class="table-btn-row">
                          <button type="button" class="reject table-btn-cancel" data-cancel-appt="${a.id}">Cancel</button>
                        </div>`
                     : `<span class="muted">-</span>`
                 }`
          }
        </div>
      `;

      return `
        <tr>
          <td>
            <div class="doc-title">${escapeHtml(docType)}</div>
            <div class="meta-line"><b>Resident:</b> ${escapeHtml(
              residentName
            )} · <b>Contact:</b> ${escapeHtml(contactVal)}</div>
            <div class="meta-line"><b>Address:</b> ${escapeHtml(addressVal)}</div>
          </td>
          <td><div class="purpose-cell-text">${escapeHtml(a.purpose || "-")}</div></td>
          <td><div class="timestamp">${escapeHtml(submittedText)}</div></td>
          <td>${scheduleCell}</td>
          <td>${actionsCell}</td>
        </tr>
      `;
    })
    .join("");
}

async function loadBarangayModule(mod) {
  if (!currentUser) return;
  try {
    if (mod === "announcements") {
      const [annRes, infoRes] = await Promise.all([
        api("/api/announcements"),
        api("/api/barangay-info")
      ]);
      homeFeatureData.announcements = dedupeById(annRes.announcements || []);
      updateHomeFeatureDirectory();

      const info = infoRes.info || {};
      if ($("#barangay-contact-card")) {
        $("#barangay-contact-card").innerHTML = `
          <h2>${escapeHtml(info.barangay_name || "Barangay Kalinga")}</h2>
          <p class="muted">${escapeHtml(info.address || "Barangay Hall")}</p>
          <div class="post-meta">
            <span><b>Emergency:</b> ${escapeHtml(info.hotline_emergency || "911")}</span>
            <span><b>Barangay:</b> ${escapeHtml(info.hotline_barangay || "N/A")}</span>
            <span><b>Police:</b> ${escapeHtml(info.hotline_police || "N/A")}</span>
            <span><b>Health:</b> ${escapeHtml(info.hotline_health || "N/A")}</span>
          </div>
          <div class="post-actions">
            ${
              info.facebook_url
                ? `<a class="link-button secondary" href="${escapeHtml(
                    info.facebook_url
                  )}" target="_blank" rel="noopener">Facebook</a>`
                : ""
            }
            ${
              info.website_url
                ? `<a class="link-button secondary" href="${escapeHtml(
                    info.website_url
                  )}" target="_blank" rel="noopener">Website</a>`
                : ""
            }
          </div>
        `;
      }

      if ($("#barangay-info-form")) {
        const f = $("#barangay-info-form");
        Object.keys(info).forEach((k) => {
          if (f.elements[k]) f.elements[k].value = info[k] || "";
        });
      }

      if ($("#announcements-list")) {
        $("#announcements-list").innerHTML = homeFeatureData.announcements.length
          ? homeFeatureData.announcements
              .map(
                (a) => `
                  <article class="post-card announcement-feed-card ${a.emergency_type ? "emergency-announcement" : ""} ${a.severity === "Critical" ? "emergency-critical" : ""}">
                    <div class="announcement-author-row"><span class="announcement-avatar">${a.emergency_type ? "🚨" : "🏛️"}</span><div><strong>${a.emergency_type ? "BARANGAY EMERGENCY ALERT" : "BARANGAY ANNOUNCEMENT"}</strong><small>${escapeHtml(a.created_at || "")}</small></div>${a.pinned ? '<span class="pill urgent">PINNED</span>' : ""}</div>
                    <div class="post-top"><span class="pill ${escapeHtml(a.priority)}">${escapeHtml(a.emergency_type ? `${a.severity || "Low"} EMERGENCY` : a.priority)}</span><span class="muted">${escapeHtml(a.emergency_type || a.category)}${a.event_date ? ` · ${escapeHtml(a.event_date)}` : ""}</span></div>
                    <h3>${escapeHtml(a.title)}</h3>
                    ${a.image_url ? `<button type="button" class="announcement-photo-trigger" data-expand-announcement-image="${escapeHtml(a.image_url)}" aria-label="Enlarge announcement photo"><img class="announcement-photo" src="${escapeHtml(a.image_url)}" alt="Announcement photo" loading="lazy"></button>` : ""}
                    <p class="announcement-body">${escapeHtml(a.body)}</p>
                    ${a.advisory_url ? `<p><a href="${escapeHtml(a.advisory_url)}" target="_blank" rel="noopener">View official advisory</a></p>` : ""}
                    ${a.attachment_url ? `<p><a href="${escapeHtml(a.attachment_url)}" target="_blank" rel="noopener">Open attached document</a></p>` : ""}
                    ${a.expires_at ? `<small class="muted">Expires: ${escapeHtml(a.expires_at)}</small>` : ""}
                    ${
                      currentUser.role === "admin"
                        ? `<div class="post-actions"><button type="button" class="secondary" data-delete-announcement="${a.id}">Delete</button></div>`
                        : ""
                    }
                  </article>
                `
              )
              .join("")
          : `<div class="empty">No announcements posted yet.</div>`;
      }
    }

    if (mod === "incidents") {
      const { reports } = await api("/api/incidents");
      const uniqueReports = dedupeById(reports || []);
      homeFeatureData.incidents = uniqueReports;
      updateHomeFeatureDirectory();
      const canManage = ["admin", "staff"].includes(currentUser.role);

      if ($("#incidents-list")) {
        $("#incidents-list").innerHTML = uniqueReports.length
          ? uniqueReports
              .map((r) => {
                const isOwner = Number(r.reporter_id) === Number(currentUser.id);
                const canWithdraw = (isOwner && r.status === "pending") || currentUser.role === "admin";
                return `
                  <article class="post-card">
                    <div class="post-top">
                      <span class="pill ${escapeHtml(r.status)}">${escapeHtml(r.status)}</span>
                      <span class="muted">Incident: ${escapeHtml(
                        r.incident_date
                      )} · Mediation: ${escapeHtml(r.preferred_date)}</span>
                    </div>
                    <h3>${escapeHtml(r.other_party_name)}</h3>
                    <p>${escapeHtml(r.description)}</p>
                    ${
                      r.reporter_name
                        ? `<small class="muted">Filed by: ${escapeHtml(r.reporter_name)}</small>`
                        : ""
                    }
                    ${
                      r.staff_notes
                        ? `<p class="muted"><b>Staff notes:</b> ${escapeHtml(r.staff_notes)}</p>`
                        : ""
                    }
                    <div class="post-actions">
                      ${
                        canManage
                          ? `<select data-incident-status="${r.id}">
                              <option value="pending" ${
                                r.status === "pending" ? "selected" : ""
                              }>Pending</option>
                              <option value="scheduled" ${
                                r.status === "scheduled" ? "selected" : ""
                              }>Scheduled</option>
                              <option value="resolved" ${
                                r.status === "resolved" ? "selected" : ""
                              }>Resolved</option>
                              <option value="referred" ${
                                r.status === "referred" ? "selected" : ""
                              }>Referred</option>
                            </select>
                            <input type="text" placeholder="Staff note..." value="${escapeHtml(
                              r.staff_notes || ""
                            )}" data-incident-note="${r.id}">
                            <button type="button" class="primary" data-save-incident="${
                              r.id
                            }">Save</button>`
                          : ""
                      }
                      ${
                        canWithdraw
                          ? `<button type="button" class="reject" data-delete-incident="${r.id}">Withdraw</button>`
                          : ""
                      }
                    </div>
                  </article>
                `;
              })
              .join("")
          : `<div class="empty">No incident reports filed.</div>`;
      }
    }

    if (mod === "appointments") {
      renderServiceCards();
      const { appointments } = await api("/api/appointments");
      const uniqueAppts = dedupeById(appointments || []);
      homeFeatureData.appointments = uniqueAppts;
      updateHomeFeatureDirectory();
      const canManage = ["admin", "staff"].includes(currentUser.role);
      renderAppointmentsTable(uniqueAppts, canManage);
    }

    if (mod === "concerns") {
      const { concerns } = await api("/api/concerns");
      const uniqueConcerns = dedupeById(concerns || []);
      homeFeatureData.concerns = uniqueConcerns;
      updateHomeFeatureDirectory();
      const canManage = ["admin", "staff"].includes(currentUser.role);

      if ($("#concerns-list")) {
        $("#concerns-list").innerHTML = uniqueConcerns.length
          ? uniqueConcerns
              .map((c) => {
                const isOwner = Number(c.user_id) === Number(currentUser.id);
                const canDelete = isOwner || currentUser.role === "admin";
                return `
                  <article class="post-card">
                    <div class="post-top">
                      <span class="pill ${escapeHtml(c.status)}">${escapeHtml(c.status)}</span>
                      <span class="muted">${escapeHtml(c.category)} · ${escapeHtml(
                  c.location
                )}</span>
                    </div>
                    <h3>${escapeHtml(c.title)}</h3>
                    ${
                      c.image_url
                        ? `<img class="post-image" src="${escapeHtml(
                            c.image_url
                          )}" alt="Concern photo">`
                        : ""
                    }
                    <p>${escapeHtml(c.description)}</p>
                    <small class="muted">By ${escapeHtml(c.author || "Resident")}</small>
                    ${
                      c.staff_response
                        ? `<p class="muted"><b>Staff response:</b> ${escapeHtml(
                            c.staff_response
                          )}</p>`
                        : ""
                    }
                    <div class="post-actions">
                      ${
                        canManage
                          ? `<select data-concern-status="${c.id}">
                              <option value="submitted" ${
                                c.status === "submitted" ? "selected" : ""
                              }>Submitted</option>
                              <option value="in_progress" ${
                                c.status === "in_progress" ? "selected" : ""
                              }>In Progress</option>
                              <option value="resolved" ${
                                c.status === "resolved" ? "selected" : ""
                              }>Resolved</option>
                              <option value="referred" ${
                                c.status === "referred" ? "selected" : ""
                              }>Referred</option>
                            </select>
                            <input type="text" placeholder="Staff response..." value="${escapeHtml(
                              c.staff_response || ""
                            )}" data-concern-resp="${c.id}">
                            <button type="button" class="primary" data-save-concern="${
                              c.id
                            }">Save</button>`
                          : ""
                      }
                      ${
                        canDelete
                          ? `<button type="button" class="reject" data-delete-concern="${c.id}">Delete</button>`
                          : ""
                      }
                    </div>
                  </article>
                `;
              })
              .join("")
          : `<div class="empty">No community concerns submitted yet.</div>`;
      }
    }

    if (mod === "groups") {
      const { groups } = await api("/api/groups");
      const uniqueGroups = dedupeById(groups || []);
      homeFeatureData.groups = uniqueGroups;
      updateHomeFeatureDirectory();

      if ($("#groups-list")) {
        $("#groups-list").innerHTML = uniqueGroups.length
          ? uniqueGroups
              .map(
                (g) => `
                  <article class="post-card community-group-card">
                    ${g.image_url ? `<img class="group-shared-image" data-expand-group-image="${escapeHtml(g.image_url)}" src="${escapeHtml(g.image_url)}" alt="${escapeHtml(g.name)} profile picture">` : ""}
                    <h3>${escapeHtml(g.name)}</h3>
                    ${g.approval_status === "pending" ? `<span class="pill pending">Awaiting admin approval</span>` : ""}
                    <p>${escapeHtml(g.description || "")}</p>
                    <div class="post-meta"><span>${escapeHtml(g.member_count)} members</span></div>
                    <div class="post-actions">
                      ${(currentUser.role === "admin" || Number(g.created_by) === Number(currentUser.id)) ? `<button type="button" class="secondary" data-manage-group="${g.id}">Manage members</button>` : ""}
                      ${currentUser.role === "admin" && g.approval_status === "pending" ? `<button type="button" class="primary blue-action" data-review-group="${g.id}" data-group-status="approved">Approve group</button><button type="button" class="reject" data-review-group="${g.id}" data-group-status="rejected">Reject group</button>` : ""}
                      ${g.approval_status === "pending" ? (Number(g.created_by)===Number(currentUser.id) ? `<button type="button" class="secondary" disabled>Pending admin approval</button>` : "") : (
                        g.joined
                          ? `<button type="button" class="primary" data-open-group="${
                              g.id
                            }" data-group-name="${escapeHtml(g.name)}">Open chat</button>
                             <button type="button" class="secondary" data-leave-group="${
                               g.id
                             }">Leave</button>`
                          : (g.requested ? `<button type="button" class="secondary" disabled>Request pending</button>` : `<button type="button" class="primary" data-join-group="${g.id}">Request to join</button>`)
                      )}
                    </div>
                  </article>
                `
              )
              .join("")
          : `<div class="empty">No community groups yet.</div>`;
      }
    }

    if (mod === "transport") {
      const { todas } = await api("/api/transport");
      const uniqueTodas = dedupeById(todas || []);
      homeFeatureData.todas = uniqueTodas;
      updateHomeFeatureDirectory();
      const canManage = ["admin", "staff"].includes(currentUser.role);

      if ($("#transport-list")) {
        $("#transport-list").innerHTML = uniqueTodas.length
          ? uniqueTodas
              .map(
                (t) => `
                  <article class="post-card">
                    <div class="post-top"><span class="pill found">${escapeHtml(t.available_units)} available</span><span class="pill">${escapeHtml(Math.max(0, Number(t.total_units)-Number(t.available_units)))} occupied / ${escapeHtml(t.total_units)} total</span></div>
                    <h3>${escapeHtml(t.toda_name)}</h3>
                    <p><b>Estimated wait:</b> ${escapeHtml(t.wait_minutes || 0)} minutes</p>
                    <p><b>Routes:</b> ${escapeHtml(t.routes || "Not provided")}</p>
                    <p><b>Contact:</b> ${escapeHtml(t.contact_name || "TODA")}${t.contact_phone ? ` · ${escapeHtml(t.contact_phone)}` : ""}</p>
                    <p><b>Terminal:</b> ${escapeHtml(t.terminal_address || "Address not provided")}</p>
                    ${t.latitude && t.longitude ? `<iframe class="toda-terminal-map" title="Map of ${escapeHtml(t.toda_name)} terminal" loading="lazy" src="https://www.openstreetmap.org/export/embed.html?bbox=${Number(t.longitude)-0.006}%2C${Number(t.latitude)-0.006}%2C${Number(t.longitude)+0.006}%2C${Number(t.latitude)+0.006}&layer=mapnik&marker=${Number(t.latitude)}%2C${Number(t.longitude)}"></iframe><p><a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${encodeURIComponent(t.latitude)}&mlon=${encodeURIComponent(t.longitude)}#map=17/${encodeURIComponent(t.latitude)}/${encodeURIComponent(t.longitude)}">Open larger map</a></p>` : (t.terminal_address ? `<p><a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.terminal_address)}">View terminal map</a></p>` : "")}
                    <small class="muted">Last updated: ${escapeHtml(t.updated_at || "")}</small>
                    <button type="button" class="secondary" data-toda-history="${t.id}">View availability history</button>
                    ${Number(t.owner_user_id) === Number(currentUser.id) ? `<button type="button" class="secondary" data-update-toda="${t.id}">Update my TODA availability</button>` : ""}
                    ${
                      canManage
                        ? `<div class="post-actions"><button type="button" class="reject" data-delete-toda="${t.id}">Remove</button></div>`
                        : ""
                    }
                  </article>
                `
              )
              .join("")
          : `<div class="empty">No TODA availability posted yet.</div>`;
      }
    }

    if (mod === "assistance") {
      const programData = await api("/api/assistance/programs").catch(() => ({programs:[]}));
      ["#assistance-resident-program","#assistance-stub-program"].forEach(selector => {
        const select=$(selector);
        if(select){
          const previous=select.value;
          select.innerHTML='<option value="">Select program</option>'+(programData.programs||[]).map(p=>`<option value="${escapeHtml(p.program_name)}">${escapeHtml(p.program_name)}${p.distribution_date?` — ${escapeHtml(p.distribution_date)}`:""}</option>`).join("");
          if(previous) select.value=previous;
        }
      });
      if (["admin","staff"].includes(currentUser.role)) {
        const verificationData=await api("/api/staff/assistance/verification-requests").catch(()=>({requests:[]}));
        const requests=verificationData.requests||[];
        if($("#assistance-identity-requests")){
          $("#assistance-identity-requests").innerHTML=requests.length?requests.map(r=>`
            <article class="claim-row">
              <div>
                <strong>${escapeHtml(r.submitted_name)}</strong>
                <p class="muted">Approved list: ${escapeHtml(r.listed_name)} · Program: ${escapeHtml(r.program_name)}</p>
                <p class="muted">${r.eligibility_status === "pending" ? "⚠ Name not yet approved / manual review required · " : ""}ID type: ${escapeHtml(r.id_type)} · Account: ${escapeHtml(r.account_name)} · Submitted: ${escapeHtml(r.created_at)}</p>
                ${r.ocr_text?`<details><summary>Extracted ID text</summary><p class="muted">${escapeHtml(r.ocr_text.slice(0,1200))}</p></details>`:""}
                <img class="assistance-id-preview" src="/api/staff/assistance/verification-requests/${r.id}/id-image" alt="Claimant ID submitted for verification" loading="lazy">
              </div>
              <div class="header-actions">
                <button type="button" class="approve" data-review-assistance-id="${r.id}" data-review-status="verified">Verify identity</button>
                <button type="button" class="reject" data-review-assistance-id="${r.id}" data-review-status="rejected">Reject</button>
              </div>
            </article>`).join(""):`<div class="empty">No pending identity verification requests.</div>`;
        }
      }
      const myClaimsRes = await api("/api/assistance/my-claims").catch(() => ({ claims: [] }));
      const uniqueMyClaims = dedupeById(myClaimsRes.claims || []);
      homeFeatureData.assistanceClaims = uniqueMyClaims;
      updateHomeFeatureDirectory();

      if ($("#my-assistance-claims-list")) {
        $("#my-assistance-claims-list").innerHTML = uniqueMyClaims.length
          ? uniqueMyClaims
              .map(
                (c) => `
                  <div class="claim-row">
                    <div>
                      <strong>${escapeHtml(c.program_name)}</strong>
                      <p class="muted">Ref: ${escapeHtml(
                        c.household_reference || "-"
                      )} · Status: ${escapeHtml(c.claim_status)}</p>
                    </div>
                  </div>
                `
              )
              .join("")
          : `<div class="empty">No assistance claim requests submitted yet.</div>`;
      }

      if (currentUser.role === "admin") {
        const qs = new URLSearchParams({ q: $("#assistance-search")?.value || "", status: $("#assistance-status-filter")?.value || "" });
        const { beneficiaries } = await api(`/api/admin/assistance/beneficiaries?${qs}`);
        const uniqueBeneficiaries = dedupeById(beneficiaries || []);
        const programList=$("#assistance-admin-program-list");
        if(programList) programList.innerHTML=(programData.programs||[]).length?(programData.programs||[]).map(p=>`<article class="assistance-program-item ${selectedAssistanceProgram===p.program_name?'selected':''}"><button type="button" class="assistance-program-open" data-open-assistance-program="${escapeHtml(p.program_name)}"><span class="assistance-program-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM8 9h8M8 13h5"/></svg></span><span><strong>${escapeHtml(p.program_name)}</strong><small>${escapeHtml(p.category||"General")} · Distribution: ${escapeHtml(p.distribution_date||"To be announced")}</small></span></button><button type="button" class="reject" data-delete-ayuda-program="${encodeURIComponent(p.program_name)}">Delete</button></article>`).join(""):`<p class="muted">No programs created yet.</p>`;
        const claimantsPanel=$("#assistance-program-claimants");
        if(claimantsPanel && selectedAssistanceProgram){
          const selectedRows=await api(`/api/admin/assistance/beneficiaries?${new URLSearchParams({program:selectedAssistanceProgram})}`);
          const claimants=selectedRows.beneficiaries||[];
          claimantsPanel.classList.remove("hidden");
          claimantsPanel.innerHTML=`<div class="assistance-claimants-header"><div><h3>${escapeHtml(selectedAssistanceProgram)}</h3><p class="muted">${claimants.length} registered claimant(s)</p></div><button type="button" class="secondary" data-close-assistance-program>Close list</button></div>`+(claimants.length?claimants.map(b=>`<article class="claim-row"><div><strong>${escapeHtml(b.full_name)}</strong><p class="muted">Reference: ${escapeHtml(b.reference_code)} · Household: ${escapeHtml(b.household_reference||"—")}</p><p class="muted">Approval: <b>${b.eligibility_status==="eligible"?"Approved":b.eligibility_status==="ineligible"?"Rejected":"Pending approval"}</b> · Identity: ${escapeHtml(b.verification_status||"Not submitted")} · Stub: ${escapeHtml(b.stub_status||"not_issued")}</p></div><div class="header-actions"><button type="button" class="approve" data-program-eligibility="${b.id}" data-program-status="eligible" ${b.eligibility_status==="eligible"?"disabled":""}>Approve</button><button type="button" class="reject" data-program-eligibility="${b.id}" data-program-status="ineligible" ${b.eligibility_status==="ineligible"?"disabled":""}>Reject</button></div></article>`).join(""):`<div class="empty">No claimants have been registered under this program yet.</div>`);
        } else if(claimantsPanel){claimantsPanel.classList.add("hidden");claimantsPanel.innerHTML="";}
        if ($("#beneficiaries-list")) {
          $("#beneficiaries-list").innerHTML = uniqueBeneficiaries.length
            ? uniqueBeneficiaries
                .map(
                  (b) => `
                    <div class="claim-row">
                      <div>
                        <strong>${escapeHtml(b.full_name)}</strong> - ${escapeHtml(
                    b.program_name
                  )}
                        <p class="muted">Reference: <b>${escapeHtml(b.reference_code)}</b> · Eligibility: ${escapeHtml(b.eligibility_status || "eligible")} · Verification: ${escapeHtml(b.verification_status || "not submitted")}</p>
                        <p class="muted">Stub: ${escapeHtml(b.stub_status || "not_issued")} · Verified by: ${escapeHtml(b.verifier_name || "—")} · Verified on: ${escapeHtml(b.verified_at || "—")} · Approved: ${escapeHtml(b.approved_at || "—")}</p>
                        <p class="muted">Stub release: ${escapeHtml(b.stub_release_method || "—")} ${b.stub_issued_at ? "· " + escapeHtml(b.stub_issued_at) : ""} · Distributed: ${escapeHtml(b.distributed_at || "—")}</p>
                        <p class="muted">Household: ${escapeHtml(b.household_reference || "-")} · Created: ${escapeHtml(b.created_at || "-")}</p>
                      </div>
                      <div class="header-actions">
                        <button type="button" data-print-assistance="${b.id}">Print receipt</button>
                        <select aria-label="Eligibility status" data-eligibility-id="${b.id}"><option value="eligible" ${(b.eligibility_status || "eligible")==="eligible"?"selected":""}>Approved</option><option value="pending" ${b.eligibility_status==="pending"?"selected":""}>Pending approval</option><option value="ineligible" ${b.eligibility_status==="ineligible"?"selected":""}>Not eligible</option></select>
                        <select class="assistance-status-control" aria-label="Stub and distribution status" data-assistance-status-id="${b.id}">
                          <option value="not_issued" ${(b.stub_status||"not_issued")==="not_issued"?"selected":""}>Stub not issued</option>
                          <option value="online_issued" ${b.stub_status==="online_issued"?"selected":""}>Stub issued online</option>
                          <option value="hall_released" ${b.stub_status==="hall_released"?"selected":""}>Collected at Barangay Hall</option>
                          <option value="claimed" ${b.stub_status==="claimed"?"selected":""}>Assistance distributed</option>
                        </select>
                      </div>
                    </div>
                  `
                )
                .join("")
            : `<div class="empty">No beneficiaries added yet.</div>`;
        }
        const report = await api("/api/admin/assistance/reports");
        if ($("#assistance-report-list")) {
          const rows = (report.summary || []).map(r => `<div class="claim-row"><div><strong>${escapeHtml(r.program_name)}</strong><p class="muted">${r.total} registered · ${r.eligible} approved · ${r.identity_pending||0} verification pending · ${r.identity_verified||0} verified · ${r.claimed} distributed</p></div></div>`);
          const history = (report.history || []).slice(0,12).map(h => `<div class="claim-row"><div><strong>${escapeHtml(h.action)}</strong><p class="muted">${escapeHtml(h.full_name || "Beneficiary record")} · ${escapeHtml(h.program_name || "-")} · ${escapeHtml(h.staff_name || "Staff")} · ${escapeHtml(h.created_at)}</p></div></div>`);
          $("#assistance-report-list").innerHTML = rows.concat(history).join("") || `<div class="empty">No distribution history yet.</div>`;
        }
      }
      if (["admin","staff"].includes(currentUser.role) && $("#assistance-staff-beneficiaries")) {
        const qs=new URLSearchParams({q:$("#assistance-staff-search")?.value||"",status:$("#assistance-staff-status")?.value||""});
        const staffRows=await api(`/api/admin/assistance/beneficiaries?${qs}`).catch(()=>({beneficiaries:[]}));
        $("#assistance-staff-beneficiaries").innerHTML=(staffRows.beneficiaries||[]).map(b=>`<div class="claim-row"><div><strong>${escapeHtml(b.full_name)}</strong> · ${escapeHtml(b.program_name)}<p class="muted">Verification: ${escapeHtml(b.verification_status||"not submitted")} · Approved: ${escapeHtml(b.approved_at||"—")} · Verified by: ${escapeHtml(b.verifier_name||"—")} · Verified on: ${escapeHtml(b.verified_at||"—")}</p><p class="muted">Stub: ${escapeHtml(b.stub_status||"not_issued")} · Release: ${escapeHtml(b.stub_release_method||"—")} · Distributed: ${escapeHtml(b.distributed_at||"—")}</p></div><select class="assistance-status-control" aria-label="Update stub status" data-assistance-status-id="${b.id}"><option value="not_issued" ${(b.stub_status||"not_issued")==="not_issued"?"selected":""}>Stub not issued</option><option value="online_issued" ${b.stub_status==="online_issued"?"selected":""}>Stub issued online</option><option value="hall_released" ${b.stub_status==="hall_released"?"selected":""}>Collected at Barangay Hall</option><option value="claimed" ${b.stub_status==="claimed"?"selected":""}>Assistance distributed</option></select></div>`).join("")||`<div class="empty">No beneficiary records found.</div>`;
      }
    }

    if (mod === "staff") {
      if (["admin", "staff"].includes(currentUser.role)) {
        const [att, sched] = await Promise.all([
          api("/api/staff/attendance"),
          api("/api/staff/schedules?all=1")
        ]);
        staffSchedulesCache = dedupeById(sched.schedules || []);
        const uniqueAtt = dedupeById(att.attendance || []);

        if ($("#staff-attendance-list")) {
          $("#staff-attendance-list").innerHTML = uniqueAtt.length
            ? uniqueAtt
                .map(
                  (a) => `
                    <div class="claim-row">
                      <div>
                        <strong>In: ${escapeHtml(a.clock_in)}</strong> · Out: ${escapeHtml(
                    a.clock_out || "Active session"
                  )}
                        ${a.note ? `<p class="muted">${escapeHtml(a.note)}</p>` : ""}
                      </div>
                    </div>
                  `
                )
                .join("")
            : `<div class="empty">No attendance logs yet.</div>`;
        }

        if ($("#staff-schedules-list")) {
          $("#staff-schedules-list").innerHTML = staffSchedulesCache.length
            ? staffSchedulesCache
                .map(
                  (s) => `
                    <div class="claim-row">
                      <div>
                        <strong>${escapeHtml(s.full_name || "Staff")}</strong> (${escapeHtml(
                    s.position || "Barangay Staff"
                  )})
                        <p class="muted">${escapeHtml(s.work_date)} · ${escapeHtml(
                    formatTime12Hour(s.start_time)
                  )} - ${escapeHtml(formatTime12Hour(s.end_time))} · Status: ${escapeHtml(
                    s.status
                  )}</p>
                        ${s.note ? `<small class="muted">Note: ${escapeHtml(s.note)}</small>` : ""}
                      </div>
                      <div class="header-actions">
                        <button type="button" class="secondary" data-edit-schedule="${
                          s.id
                        }">Edit</button>
                        <button type="button" class="reject" data-delete-schedule="${
                          s.id
                        }">Delete</button>
                      </div>
                    </div>
                  `
                )
                .join("")
            : `<div class="empty">No duty schedules added yet.</div>`;
        }
      }

      if (currentUser.role === "admin") {
        const [reqRes, allAtt] = await Promise.all([
          api("/api/admin/staff/requests"),
          api("/api/admin/staff/attendance")
        ]);
        const uniqueReqs = dedupeById(reqRes.requests || []);
        const uniqueAllAtt = dedupeById(allAtt.attendance || []);

        if ($("#staff-requests-list")) {
          $("#staff-requests-list").innerHTML = uniqueReqs.length
            ? uniqueReqs
                .map(
                  (r) => `
                    <div class="claim-row">
                      <div>
                        <strong>${escapeHtml(r.full_name)}</strong> (${escapeHtml(r.position)})
                        <p class="muted">${escapeHtml(
                          r.request_note || "No note provided"
                        )} · Status: ${escapeHtml(r.approval_status)}</p>
                      </div>
                      <div class="header-actions">
                        <button type="button" class="approve" data-staff-req="${
                          r.user_id
                        }" data-decision="approve">Approve</button>
                        <button type="button" class="reject" data-staff-req="${
                          r.user_id
                        }" data-decision="reject">Reject</button>
                      </div>
                    </div>
                  `
                )
                .join("")
            : `<div class="empty">No pending staff registration requests.</div>`;
        }

        if ($("#admin-staff-attendance-list")) {
          $("#admin-staff-attendance-list").innerHTML = uniqueAllAtt.length
            ? uniqueAllAtt
                .map(
                  (a) => `
                    <div class="claim-row">
                      <div>
                        <strong>${escapeHtml(a.full_name)}</strong> (${escapeHtml(
                    a.position || "Staff"
                  )})
                        <p class="muted">In: ${escapeHtml(a.clock_in)} · Out: ${escapeHtml(
                    a.clock_out || "Active"
                  )} ${a.note ? `· ${escapeHtml(a.note)}` : ""}</p>
                      </div>
                    </div>
                  `
                )
                .join("")
            : `<div class="empty">No staff attendance logs recorded.</div>`;
        }
      }
    }
  } catch (e) {
    toast(e.message);
  }
}

let activeGroupId = null;

async function loadGroupPosts() {
  if (!activeGroupId) return;
  const { posts } = await api(`/api/groups/${activeGroupId}/posts`);
  const uniquePosts = dedupeById(posts || []);
  if ($("#group-posts")) {
    if (!uniquePosts.length) { $("#group-posts").innerHTML = `<div class="empty">No messages in this group yet.</div>`; }
    else {
      const cards=await Promise.all(uniquePosts.map(async p=>{
        const commentData=await api(`/api/groups/posts/${p.id}/comments`).catch(()=>({comments:[]}));
        const comments=commentData.comments||[];
        return `<article class="post-card" data-group-post-id="${p.id}"><strong>${p.post_type === "announcement" ? "📢 GROUP ANNOUNCEMENT · " : ""}${escapeHtml(p.author)}</strong><p>${escapeHtml(p.body)}</p>${p.document_url ? `<p><a href="${escapeHtml(p.document_url)}" target="_blank" rel="noopener">Open shared document</a></p>` : ""}${p.image_url ? `<img class="group-shared-image" data-expand-group-image="${escapeHtml(p.image_url)}" src="${escapeHtml(p.image_url)}" alt="Shared group image">` : ""}<small class="muted">${escapeHtml(p.created_at || "")}</small><div class="post-actions"><button type="button" class="secondary" data-react-group-post="${p.id}">👍 React</button><button type="button" class="secondary" data-comment-group-post="${p.id}">Comment</button><button type="button" class="secondary" data-report-group-post="${p.id}">Report</button></div>${comments.map(c=>`<div class="group-comment"><b>${escapeHtml(c.author)}</b><span>${escapeHtml(c.body)}</span><button type="button" class="secondary" data-react-group-comment="${c.id}">👍 ${escapeHtml(c.reaction_count||0)}</button></div>`).join("")}</article>`;
      }));
      $("#group-posts").innerHTML=cards.join("");
    }
  }
  const eventWrap=$("#group-events");
  if(eventWrap){try{const result=await api(`/api/groups/${activeGroupId}/events`);eventWrap.innerHTML=(result.events||[]).map(ev=>`<article class="post-card"><strong>${escapeHtml(ev.title)}</strong><p>${escapeHtml(ev.details||"")}</p><small class="muted">${escapeHtml(ev.event_at)}</small></article>`).join("") || `<p class="muted">No upcoming group events.</p>`;}catch{eventWrap.innerHTML="";}}
}

document.addEventListener("change", async (e) => {
  const statusEl=e.target.closest("[data-assistance-status-id]");
  if(statusEl){try{const r=await api(`/api/admin/assistance/beneficiaries/${statusEl.dataset.assistanceStatusId}/status`,{method:"PATCH",body:JSON.stringify({status:statusEl.value})});toast(r.message);await loadBarangayModule("assistance");}catch(err){toast(err.message);}return;}
  const el = e.target.closest("[data-eligibility-id]");
  if (!el) return;
  try { const r = await api(`/api/admin/assistance/beneficiaries/${el.dataset.eligibilityId}/eligibility`, { method: "PATCH", body: JSON.stringify({ eligibility_status: el.value }) }); toast(r.message); await loadBarangayModule("assistance"); }
  catch (err) { toast(err.message); }
});

document.addEventListener("click", async (e) => {
  const jumpEl = e.target.closest("[data-analytics-jump]");
  if (jumpEl) {
    const target = jumpEl.dataset.analyticsJump;
    if (target && VALID_VIEWS.has(target)) {
      showView(target);
      return;
    }
  }

  if (e.target.closest("#show-post-form")) {
    const viewSection = e.target.closest(".page-view");
    if (!viewSection || viewSection.id !== "feed-view") {
      showView("feed");
      setTimeout(() => togglePostForm(true), 60);
    } else {
      togglePostForm();
    }
    return;
  }

  if (e.target.closest("#close-post-form")) {
    togglePostForm(false);
    return;
  }

  const serviceCard = e.target.closest("[data-select-service]");
  if (serviceCard) {
    openAppointmentModal(serviceCard.dataset.selectService);
    return;
  }

  if (
    e.target.closest("#close-appt-modal") ||
    e.target.closest("#cancel-appt-btn") ||
    e.target.id === "appointment-modal-backdrop"
  ) {
    closeAppointmentModal();
    return;
  }

  if (
    e.target.closest("#request-sent-ok") ||
    e.target.id === "request-sent-modal-backdrop"
  ) {
    closeRequestSentModal();
    await loadBarangayModule("appointments");
    await loadDashboard();
    return;
  }

  const featureCard = e.target.closest(
    "[data-feature], [data-inspect-feature], [data-feature-dir]"
  );
  if (featureCard && $("#home-view") && !$("#home-view").classList.contains("hidden")) {
    const featureKey = getFeatureKeyFromEl(featureCard);
    if (featureKey) {
      e.preventDefault();
      inspectHomeFeature(featureKey);
      return;
    }
  }

  if (e.target.closest("#inspector-close")) {
    activeInspectedFeature = null;
    $("#home-feature-inspector")?.classList.add("hidden");
    document.querySelectorAll(".feature-row-card").forEach((c) => c.classList.remove("active"));
    return;
  }

  if (e.target.closest("#inspector-open-tab")) {
    if (activeInspectedFeature && FEATURE_META[activeInspectedFeature]) {
      showView(FEATURE_META[activeInspectedFeature].view);
    }
    return;
  }

  const viewBtn = e.target.closest("[data-view]");
  if (viewBtn && !viewBtn.closest("#home-feature-directory")) {
    showView(viewBtn.dataset.view);
    return;
  }

  const pageBtn = e.target.closest("[data-post-page]");
  if (pageBtn && !pageBtn.disabled) {
    postPage = Math.max(1, Number(pageBtn.dataset.postPage));
    renderPosts(postsCache);
    return;
  }

  const openPostBtn = e.target.closest("[data-open-post]");
  if (openPostBtn) return openPostDetail(openPostBtn.dataset.openPost);

  if (e.target.id === "close-post-modal" || e.target.id === "post-modal-backdrop") {
    return closePostModal();
  }

  const claimBtn = e.target.closest("[data-claim]");
  if (claimBtn) return openClaimModal(claimBtn.dataset.claim);

  if (
    e.target.id === "close-claim-modal" ||
    e.target.id === "cancel-claim-btn" ||
    e.target.id === "claim-modal-backdrop"
  ) {
    return closeClaimModal();
  }

  const delBtn = e.target.closest("[data-delete]");
  if (delBtn) return openConfirmDeleteModal(delBtn.dataset.delete);

  const delUserBtn = e.target.closest("[data-delete-user]");
  if (delUserBtn) {
    return openConfirmDeleteUserModal(delUserBtn.dataset.deleteUser, delUserBtn.dataset.userName);
  }

  if (
    e.target.id === "close-confirm-modal" ||
    e.target.id === "cancel-confirm-btn" ||
    e.target.id === "confirm-modal-backdrop"
  ) {
    return closeConfirmDeleteModal();
  }

  if (e.target.id === "confirm-modal-yes") {
    const postIdToDelete = pendingDeletePostId;
    const userIdToDelete = pendingDeleteUserId;
    closeConfirmDeleteModal();

    if (postIdToDelete) {
      try {
        const r = await api(`/api/posts/${postIdToDelete}`, { method: "DELETE" });
        toast(r.message || "Post deleted.");
        if (Number(activeModalPostId) === Number(postIdToDelete)) closePostModal();
        await loadPosts();
        if (currentUser?.role === "admin") await loadAdmin();
      } catch (err) {
        toast(err.message);
      }
      return;
    }

    if (userIdToDelete) {
      try {
        const r = await api(`/api/conversations/user/${userIdToDelete}`, { method: "DELETE" });
        toast(r.message || "Conversations deleted.");
        activeConversationId = null;
        if ($("#thread-header")) $("#thread-header").innerHTML = "";
        if ($("#messages-thread"))
          $("#messages-thread").innerHTML = `<div class="empty">Select a conversation.</div>`;
        $("#message-form")?.classList.add("hidden");
        renderConversationDetails(null);
        await loadConversations();
      } catch (err) {
        toast(err.message);
      }
      return;
    }
  }

  const markClaimedBtn = e.target.closest("[data-mark-claimed]");
  if (markClaimedBtn) {
    try {
      const postId = Number(markClaimedBtn.dataset.markClaimed);
      const r = await api(`/api/posts/${postId}/claimed`, { method: "POST" });
      toast(r.message || "Marked as claimed.");
      await loadPosts();
      if (Number(activeModalPostId) === postId) await openPostDetail(postId);
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const msgUserBtn = e.target.closest("[data-message-user]");
  if (msgUserBtn) {
    try {
      const recipientId = Number(msgUserBtn.dataset.messageUser);
      const postId = msgUserBtn.dataset.postId ? Number(msgUserBtn.dataset.postId) : null;
      const r = await api("/api/conversations", {
        method: "POST",
        body: JSON.stringify({ recipientId, postId })
      });
      closePostModal();
      showView("messages");
      await openConversation(r.conversationId);
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const openConvoBtn = e.target.closest("[data-open-convo]");
  if (openConvoBtn) return openConversation(openConvoBtn.dataset.openConvo);

  const respondConvoBtn = e.target.closest("[data-respond-convo]");
  if (respondConvoBtn) {
    try {
      const convoId = Number(respondConvoBtn.dataset.respondConvo);
      const action = respondConvoBtn.dataset.action;
      const r = await api(`/api/conversations/${convoId}/respond`, {
        method: "POST",
        body: JSON.stringify({ action })
      });
      toast(r.message);
      await openConversation(convoId);
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const replyBtn = e.target.closest("[data-reply]");
  if (replyBtn) {
    const form = replyBtn.nextElementSibling;
    if (form && form.classList.contains("reply-form")) {
      form.classList.toggle("hidden");
      form.querySelector("input")?.focus();
    }
    return;
  }

  const openNotifBtn = e.target.closest("[data-open-notif]");
  if (openNotifBtn) {
    const id = openNotifBtn.dataset.openNotif;
    const link = openNotifBtn.dataset.link || "feed";
    await api(`/api/notifications/${id}/read`, { method: "POST" });
    if (link.startsWith("post:")) {
      const pid = link.split(":")[1];
      showView("feed");
      setTimeout(() => openPostDetail(pid), 100);
    } else if (link.startsWith("group-post:")) {
      const [, groupId, postId] = link.split(":");
      showView("groups");
      setTimeout(async () => {
        try {
          activeGroupId = Number(groupId);
          const group = (await api("/api/groups")).groups?.find(g => Number(g.id) === Number(groupId));
          if (!group) { toast("This group is no longer available or you do not have access."); return; }
          $("#group-detail")?.classList.remove("hidden");
          $("#group-detail-title").textContent = group.name;
          await loadGroupPosts();
          const target = document.querySelector(`[data-group-post-id="${Number(postId)}"]`);
          target?.scrollIntoView({ behavior: "smooth", block: "center" });
          target?.classList.add("notification-highlight");
          setTimeout(() => target?.classList.remove("notification-highlight"), 2400);
        } catch (err) { toast(err.message); }
      }, 120);
    } else if (VALID_VIEWS.has(link)) {
      showView(link);
    }
    loadNotifications();
    return;
  }

  const markReadBtn = e.target.closest("[data-mark-read]");
  if (markReadBtn) {
    await api(`/api/notifications/${markReadBtn.dataset.markRead}/read`, { method: "POST" });
    return loadNotifications();
  }

  const markUnreadBtn = e.target.closest("[data-mark-unread]");
  if (markUnreadBtn) {
    await api(`/api/notifications/${markUnreadBtn.dataset.markUnread}/unread`, { method: "POST" });
    return loadNotifications();
  }

  const delNotifBtn = e.target.closest("[data-delete-notif]");
  if (delNotifBtn) {
    await api(`/api/notifications/${delNotifBtn.dataset.deleteNotif}`, { method: "DELETE" });
    toast("Notification deleted.");
    return loadNotifications();
  }

  const claimDecBtn = e.target.closest("[data-claim-decision]");
  if (claimDecBtn) {
    try {
      const r = await api(`/api/claims/${claimDecBtn.dataset.claimDecision}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision: claimDecBtn.dataset.decision })
      });
      toast(r.message);
      loadClaims();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const delClaimBtn = e.target.closest("[data-delete-claim]");
  if (delClaimBtn) {
    try {
      const r = await api(`/api/claims/${delClaimBtn.dataset.deleteClaim}`, { method: "DELETE" });
      toast(r.message || "Claim request deleted.");
      loadClaims();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const adminDecBtn = e.target.closest("#queue-list [data-decision]");
  if (adminDecBtn) {
    try {
      const r = await api(`/api/admin/posts/${adminDecBtn.dataset.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision: adminDecBtn.dataset.decision })
      });
      toast(r.message);
      await loadAdmin();
      await loadPosts();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const promoteBtn = e.target.closest("[data-promote-staff]");
  if (promoteBtn) {
    try {
      const userId = Number(promoteBtn.dataset.promoteStaff);
      const r = await api("/api/admin/staff", {
        method: "POST",
        body: JSON.stringify({ user_id: userId, position: "Barangay Staff" })
      });
      toast(r.message || "User promoted to Barangay Staff.");
      await loadUsers();
      if (currentUser?.role === "admin") await loadAdminAnalytics();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const deactivateStaffBtn = e.target.closest("[data-deactivate-staff]");
  if (deactivateStaffBtn) {
    try {
      const userId = Number(deactivateStaffBtn.dataset.deactivateStaff);
      const r = await api(`/api/admin/staff/${userId}/deactivate`, { method: "PATCH" });
      toast(r.message || "Staff access deactivated.");
      await loadUsers();
      if (currentUser?.role === "admin") await loadAdminAnalytics();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const deactivateUserBtn = e.target.closest("[data-deactivate-user]");
  if (deactivateUserBtn) {
    try {
      const userId = Number(deactivateUserBtn.dataset.deactivateUser);
      const r = await api(`/api/admin/users/${userId}/deactivate`, { method: "PATCH" });
      usersCache = usersCache.filter((u) => Number(u.id) !== userId);
      renderUsersList(usersCache);
      toast(r.message || "User deleted.");
      await loadUsers();
      if (currentUser?.role === "admin") await loadAdminAnalytics();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const delAnnBtn = e.target.closest("[data-delete-announcement]");
  if (delAnnBtn) {
    await api(`/api/admin/announcements/${delAnnBtn.dataset.deleteAnnouncement}`, {
      method: "DELETE"
    });
    toast("Announcement deleted.");
    return loadBarangayModule("announcements");
  }

  const saveIncBtn = e.target.closest("[data-save-incident]");
  if (saveIncBtn) {
    const id = saveIncBtn.dataset.saveIncident;
    const status = $(`[data-incident-status="${id}"]`)?.value;
    const staff_notes = $(`[data-incident-note="${id}"]`)?.value || "";
    const r = await api(`/api/staff/incidents/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status, staff_notes })
    });
    toast(r.message);
    return loadBarangayModule("incidents");
  }

  const delIncBtn = e.target.closest("[data-delete-incident]");
  if (delIncBtn) {
    await api(`/api/incidents/${delIncBtn.dataset.deleteIncident}`, { method: "DELETE" });
    toast("Incident report withdrawn.");
    return loadBarangayModule("incidents");
  }

  const saveApptBtn = e.target.closest("[data-save-appt]");
  if (saveApptBtn) {
    const id = saveApptBtn.dataset.saveAppt;
    const status = $(`[data-appt-status="${id}"]`)?.value;
    const release_date = $(`[data-appt-release-date="${id}"]`)?.value || "";
    const release_time = $(`[data-appt-release-time="${id}"]`)?.value || "";
    const pickup_location = $(`[data-appt-pickup="${id}"]`)?.value || "Barangay Hall";
    const staff_notes = $(`[data-appt-note="${id}"]`)?.value || "";

    try {
      const r = await api(`/api/staff/appointments/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          release_date,
          release_time,
          pickup_location,
          staff_notes
        })
      });
      toast(r.message || "Appointment updated successfully.");
      await loadBarangayModule("appointments");
      await loadDashboard();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const cancelApptBtn = e.target.closest("[data-cancel-appt]");
  if (cancelApptBtn) {
    try {
      await api(`/api/appointments/${cancelApptBtn.dataset.cancelAppt}/cancel`, {
        method: "PATCH"
      });
      toast("Appointment cancelled successfully.");
      await loadBarangayModule("appointments");
      await loadDashboard();
    } catch (err) {
      toast(err.message);
    }
    return;
  }

  const saveConcernBtn = e.target.closest("[data-save-concern]");
  if (saveConcernBtn) {
    const id = saveConcernBtn.dataset.saveConcern;
    const status = $(`[data-concern-status="${id}"]`)?.value;
    const staff_response = $(`[data-concern-resp="${id}"]`)?.value || "";
    const r = await api(`/api/staff/concerns/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status, staff_response })
    });
    toast(r.message);
    return loadBarangayModule("concerns");
  }

  const delConcernBtn = e.target.closest("[data-delete-concern]");
  if (delConcernBtn) {
    await api(`/api/concerns/${delConcernBtn.dataset.deleteConcern}`, { method: "DELETE" });
    toast("Concern deleted.");
    return loadBarangayModule("concerns");
  }

  const joinGrpBtn = e.target.closest("[data-join-group]");
  if (joinGrpBtn) {
    await api(`/api/groups/${joinGrpBtn.dataset.joinGroup}/join`, { method: "POST" });
    toast("Membership request sent to the group administrators.");
    return loadBarangayModule("groups");
  }

  const leaveGrpBtn = e.target.closest("[data-leave-group]");
  if (leaveGrpBtn) {
    await api(`/api/groups/${leaveGrpBtn.dataset.leaveGroup}/leave`, { method: "POST" });
    toast("Left group.");
    $("#group-detail")?.classList.add("hidden");
    return loadBarangayModule("groups");
  }

  const openGrpBtn = e.target.closest("[data-open-group]");
  if (openGrpBtn) {
    activeGroupId = Number(openGrpBtn.dataset.openGroup);
    if ($("#group-detail-title")) {
      $("#group-detail-title").textContent = openGrpBtn.dataset.groupName || "Group Discussion";
    }
    $("#group-detail")?.classList.remove("hidden");
    return loadGroupPosts();
  }

  const delTodaBtn = e.target.closest("[data-delete-toda]");
  if (delTodaBtn) {
    await api(`/api/staff/transport/${delTodaBtn.dataset.deleteToda}`, { method: "DELETE" });
    toast("TODA record removed.");
    return loadBarangayModule("transport");
  }

  const printAssistance = e.target.closest("[data-print-assistance]");
  if (printAssistance) {
    const row = printAssistance.closest(".claim-row");
    const html = `<html><head><title>Ayuda Beneficiary Receipt</title><style>body{font:16px Arial;padding:32px}h1{font-size:22px}small{color:#555}</style></head><body><h1>Barangay Ayuda Assistance</h1><h2>Beneficiary Registration / Claim Stub</h2>${row.innerText.split("\n").map(x=>`<p>${escapeHtml(x)}</p>`).join("")}<p>Staff signature: ____________________</p><small>Keep reference codes confidential. This is not proof of distribution unless marked claimed by authorized staff.</small><script>window.print()<\/script></body></html>`;
    const w = window.open("", "_blank"); if (w) { w.document.write(html); w.document.close(); } else toast("Allow pop-ups to print the receipt.");
    return;
  }

  const verifyClaimBtn = e.target.closest("[data-verify-claim]");
  if (verifyClaimBtn) {
    const r = await api(`/api/staff/assistance/${verifyClaimBtn.dataset.verifyClaim}/verify`, {
      method: "PATCH",
      body: JSON.stringify({ action: verifyClaimBtn.dataset.action })
    });
    toast(r.message);
    return loadBarangayModule("assistance");
  }

  const staffReqBtn = e.target.closest("[data-staff-req]");
  if (staffReqBtn) {
    const r = await api(`/api/admin/staff/requests/${staffReqBtn.dataset.staffReq}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision: staffReqBtn.dataset.decision })
    });
    toast(r.message);
    await loadBarangayModule("staff");
    await loadUsers();
    if (currentUser?.role === "admin") await loadAdminAnalytics();
    return;
  }

  const editSchedBtn = e.target.closest("[data-edit-schedule]");
  if (editSchedBtn) return startEditSchedule(editSchedBtn.dataset.editSchedule);

  const delSchedBtn = e.target.closest("[data-delete-schedule]");
  if (delSchedBtn) {
    const r = await api(`/api/staff/schedules/${delSchedBtn.dataset.deleteSchedule}`, {
      method: "DELETE"
    });
    toast(r.message);
    return loadBarangayModule("staff");
  }
});

document.addEventListener("submit", async (e) => {
  const commentForm = e.target.closest("[data-comment-form]");
  if (!commentForm) return;
  e.preventDefault();
  const postId = Number(commentForm.dataset.commentForm);
  const parentCommentId = commentForm.dataset.parentId
    ? Number(commentForm.dataset.parentId)
    : null;
  const input = commentForm.querySelector('input[name="message"]');
  const message = (input?.value || "").trim();
  if (!message) return;

  try {
    await api(`/api/posts/${postId}/comments`, {
      method: "POST",
      body: JSON.stringify({ message, parentCommentId })
    });
    if (input) input.value = "";
    await loadComments(postId, `#modal-comments-${postId}`);
  } catch (err) {
    toast(err.message);
  }
});

$("#claim-modal-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!pendingClaimPostId) return;
  const msg = ($("#claim-message-input")?.value || "").trim();
  if (!msg) return;

  try {
    const r = await api(`/api/posts/${pendingClaimPostId}/claims`, {
      method: "POST",
      body: JSON.stringify({ message: msg })
    });
    closeClaimModal();
    toast(r.message);
    loadClaims();
  } catch (err) {
    toast(err.message);
  }
});

$("#appointment-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const payload = Object.fromEntries(new FormData(e.target));
    await api("/api/appointments", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    e.target.reset();
    closeAppointmentModal();
    openRequestSentModal();
  } catch (err) {
    toast(err.message);
  }
});

document.querySelectorAll(".auth-tabs .tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".auth-tabs .tab").forEach((t) => {
      const active = t === tab;
      t.classList.toggle("active", active);
      t.setAttribute("aria-selected", active ? "true" : "false");
    });
    const isLogin = tab.dataset.tab === "login";
    $("#login-form")?.classList.toggle("hidden", !isLogin);
    $("#register-form")?.classList.toggle("hidden", isLogin);
    $("#forgot-form")?.classList.add("hidden");

    const welcomeTitle = $(".auth-welcome h2");
    const welcomeSub = $(".auth-welcome p");
    if (welcomeTitle && welcomeSub) {
      welcomeTitle.textContent = isLogin ? "Welcome back" : "Create your account";
      welcomeSub.textContent = isLogin
        ? "Enter your account details."
        : "Register as a resident or request staff access.";
    }
    if ($("#auth-message")) $("#auth-message").textContent = "";
  });
});

$("#show-forgot")?.addEventListener("click", () => {
  $("#login-form")?.classList.add("hidden");
  $("#register-form")?.classList.add("hidden");
  $("#forgot-form")?.classList.remove("hidden");
});

$("#back-login")?.addEventListener("click", () => {
  $("#forgot-form")?.classList.add("hidden");
  $("#login-form")?.classList.remove("hidden");
});

$("#login-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const data = await api("/api/login", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(e.target)))
    });
    setUser(data.user);
  } catch (err) {
    if ($("#auth-message")) $("#auth-message").textContent = err.message;
  }
});

$("#register-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const data = await api("/api/register", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(e.target)))
    });
    if (data.pendingApproval) {
      e.target.reset();
      $("#staff-register-fields")?.classList.add("hidden");
      if ($("#auth-message")) {
        $("#auth-message").textContent =
          data.message ||
          "Account registered. Your Barangay Staff request is pending admin approval.";
      }
      toast(data.message || "Staff request submitted for admin approval.");
      return;
    }
    setUser(data.user);
  } catch (err) {
    if ($("#auth-message")) $("#auth-message").textContent = err.message;
  }
});

$("#forgot-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const data = await api("/api/password/forgot", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(e.target)))
    });
    if ($("#auth-message")) $("#auth-message").textContent = data.message;
  } catch (err) {
    if ($("#auth-message")) $("#auth-message").textContent = err.message;
  }
});

function moduleForm(selector, url, onSuccess) {
  $(selector)?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const body =
        e.target.enctype === "multipart/form-data"
          ? new FormData(e.target)
          : JSON.stringify(Object.fromEntries(new FormData(e.target)));
      const r = await api(url, { method: "POST", body });
      e.target.reset();
      toast(r.message);
      if (onSuccess) onSuccess(r);
    } catch (err) {
      toast(err.message);
    }
  });
}

moduleForm("#incident-form", "/api/incidents", () => loadBarangayModule("incidents"));
moduleForm("#concern-form", "/api/concerns", () => loadBarangayModule("concerns"));
moduleForm("#announcement-form", "/api/admin/announcements", () =>
  loadBarangayModule("announcements")
);


// Log out immediately when the user clicks the logout control.
document.addEventListener("click", async (e) => {
  const logoutButton = e.target.closest("#logout");
  if (!logoutButton) return;

  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation();

  if (logoutButton.dataset.loggingOut === "true") return;
  logoutButton.dataset.loggingOut = "true";

  try {
    await api("/api/logout", { method: "POST" });
    setUser(null);

    document.querySelectorAll(".auth-tabs .tab").forEach((tab) => {
      const isLogin = tab.dataset.tab === "login";
      tab.classList.toggle("active", isLogin);
      tab.setAttribute("aria-selected", isLogin ? "true" : "false");
    });
    $("#login-form")?.classList.remove("hidden");
    $("#register-form")?.classList.add("hidden");
    $("#forgot-form")?.classList.add("hidden");
    if ($("#auth-message")) $("#auth-message").textContent = "";
  } catch (err) {
    toast(err.message);
  } finally {
    delete logoutButton.dataset.loggingOut;
  }
}, true);

$("#barangay-info-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const r = await api("/api/admin/barangay-info", {
      method: "PUT",
      body: JSON.stringify(Object.fromEntries(new FormData(e.target)))
    });
    toast(r.message);
    loadBarangayModule("announcements");
  } catch (err) {
    toast(err.message);
  }
});

moduleForm("#transport-form", "/api/staff/transport", () => loadBarangayModule("transport"));
moduleForm("#group-form", "/api/groups", () => loadBarangayModule("groups"));
$("#beneficiary-bulk-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const r = await api("/api/admin/assistance/beneficiaries/bulk", { method: "POST", body: JSON.stringify({
      program_name: fd.get("program_name"), household_reference: fd.get("household_reference"),
      names: String(fd.get("names") || "").split(/\r?\n/).map(x => x.trim()).filter(Boolean)
    }) });
    toast(r.message);
    if ($("#generated-reference")) $("#generated-reference").textContent = r.created.map(x => `${x.full_name}: ${x.reference_code}`).join(" | ") + (r.skipped.length ? ` · Duplicates skipped: ${r.skipped.join(", ")}` : "");
    e.target.reset(); await loadBarangayModule("assistance");
  } catch (err) { toast(err.message); }
});

$("#assistance-program-form")?.addEventListener("submit", async (e) => {
  e.preventDefault(); const fd = new FormData(e.target);
  try { const r = await api("/api/admin/assistance/programs", { method: "POST", body: JSON.stringify({
    ...Object.fromEntries(fd), auto_announce: fd.get("auto_announce") === "1"
  }) }); toast(r.message); e.target.reset(); await loadBarangayModule("assistance"); }
  catch (err) { toast(err.message); }
});


document.addEventListener("click", async (e) => {
  const tab=e.target.closest("[data-assistance-tab]");
  if(tab){
    const key=tab.dataset.assistanceTab;
    const scope=tab.closest("#assistance-admin, #assistance-staff");
    scope?.querySelectorAll("[data-assistance-tab]").forEach(b=>{const active=b===tab;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active));});
    scope?.querySelectorAll("[data-assistance-panel]").forEach(panel=>panel.classList.toggle("hidden",panel.dataset.assistancePanel!==key));
    return;
  }
  const openProgram=e.target.closest("[data-open-assistance-program]");
  if(openProgram){selectedAssistanceProgram=openProgram.dataset.openAssistanceProgram;await loadBarangayModule("assistance");return;}
  if(e.target.closest("[data-close-assistance-program]")){selectedAssistanceProgram="";await loadBarangayModule("assistance");return;}
  const decision=e.target.closest("[data-program-eligibility]");
  if(decision){
    const id=decision.dataset.programEligibility,status=decision.dataset.programStatus;
    const action=status==="eligible"?"approve":"reject";
    if(!confirm(`${action.charAt(0).toUpperCase()+action.slice(1)} this beneficiary?`))return;
    try{const result=await api(`/api/admin/assistance/beneficiaries/${id}/eligibility`,{method:"PATCH",body:JSON.stringify({eligibility_status:status})});toast(result.message);await loadBarangayModule("assistance");}catch(err){toast(err.message);}
    return;
  }
});

$("#assistance-search-button")?.addEventListener("click",()=>loadBarangayModule("assistance"));
$("#assistance-staff-search-button")?.addEventListener("click",()=>loadBarangayModule("assistance"));
["#assistance-staff-search","#assistance-staff-status"].forEach(sel=>$(sel)?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();loadBarangayModule("assistance");}}));
["#assistance-search", "#assistance-status-filter"].forEach(sel => $(sel)?.addEventListener("keydown", e => {if(e.key==="Enter"){e.preventDefault();loadBarangayModule("assistance");}}));
$("#assistance-search")?.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); loadBarangayModule("assistance"); } });

moduleForm("#staff-account-form", "/api/admin/staff", () => {
  loadBarangayModule("staff");
  loadUsers();
});
$("#assistance-identity-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form=e.currentTarget;
  const message=$("#assistance-verification-message");
  try {
    const data=new FormData(form);
    const result=await api("/api/assistance/verification-request",{method:"POST",body:data});
    if(message) message.textContent=result.message;
    form.reset();
    $("#assistance-ocr-text").value="";
    await loadBarangayModule("assistance");
  } catch(err) { if(message) message.textContent=err.message; }
});

$("#assistance-identity-form input[name='id_image']")?.addEventListener("change", async e => {
  const file=e.target.files?.[0]; const status=$("#assistance-ocr-status"); const target=$("#assistance-ocr-text");
  if(!file||!status||!target) return;
  target.value="";
  if(!window.Tesseract){status.textContent="ID uploaded. Automatic text reading is unavailable; staff will check the printed name manually.";return;}
  status.textContent="Reading the name printed on the ID…";
  try {
    const result=await Tesseract.recognize(file,"eng");
    target.value=(result.data.text||"").slice(0,3000);
    status.textContent=target.value?"ID text scanned. Please ensure the photo is clear; staff will make the final verification.":"Could not read the ID text clearly. Staff will review the uploaded image manually.";
  } catch {status.textContent="Automatic text reading failed. Staff will review the uploaded ID manually.";}
});

$("#load-assistance-stub")?.addEventListener("click", async () => {
  const program=$("#assistance-stub-program")?.value; const target=$("#assistance-stub-result");
  if(!program||!target){toast("Select an assistance program.");return;}
  try {
    const {stub}=await api(`/api/assistance/my-stub/${encodeURIComponent(program)}`);
    target.innerHTML=`<article class="post-card assistance-print-stub"><p class="stub-barangay">${escapeHtml(stub.barangay_name||"BARANGAY")}</p><h2>AYUDA CLAIM STUB</h2><hr><p><b>Beneficiary name:</b> ${escapeHtml(stub.full_name)}</p><p><b>Program:</b> ${escapeHtml(stub.program_name)}</p><p><b>Reference number:</b> <strong>${escapeHtml(stub.reference_code)}</strong></p><p><b>Distribution date:</b> ${escapeHtml(stub.distribution_date||"To be announced")}</p><p><b>Venue:</b> ${escapeHtml(stub.distribution_location||"Barangay Hall")}</p><p><b>Verification status:</b> Verified</p><p><b>Distribution time:</b> ${escapeHtml(stub.distribution_time||"To be announced")}</p><p class="muted">Present this stub and your original ID during distribution.</p><button type="button" class="primary" id="print-private-ayuda-stub">Print claim stub</button></article>`;
    $("#print-private-ayuda-stub")?.addEventListener("click",()=>window.print());
  } catch(err){target.innerHTML=`<p class="message">${escapeHtml(err.message)}</p>`;}
});

document.addEventListener("click",async e=>{
  const deleteBtn=e.target.closest("[data-delete-ayuda-program]");
  if(deleteBtn){
    const program=decodeURIComponent(deleteBtn.dataset.deleteAyudaProgram);
    if(!confirm(`Permanently delete "${program}" and all its beneficiaries, verification requests, pending approvals, and related announcement? A separate database backup will be created first.`)) return;
    try{const result=await api(`/api/admin/assistance/programs/${encodeURIComponent(program)}`,{method:"DELETE"});toast(result.message);await loadBarangayModule("assistance");}catch(err){toast(err.message);}
    return;
  }
  const btn=e.target.closest("[data-review-assistance-id]");
  if(!btn)return;
  try{
    const id=btn.dataset.reviewAssistanceId,status=btn.dataset.reviewStatus;
    const result=await api(`/api/staff/assistance/verification-requests/${id}/review`,{method:"POST",body:JSON.stringify({status})});
    toast(result.message);loadBarangayModule("assistance");
  }catch(err){toast(err.message);}
});

$("#cancel-edit-schedule")?.addEventListener("click", resetScheduleForm);

$("#staff-schedule-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const raw = Object.fromEntries(new FormData(e.target));
    const scheduleId = String(raw.schedule_id || "").trim();
    const payload = {
      work_date: raw.work_date,
      start_time: raw.start_time,
      end_time: raw.end_time,
      note: raw.note || "",
      status: raw.status || "available"
    };
    const url = scheduleId ? `/api/staff/schedules/${scheduleId}` : "/api/staff/schedules";
    const method = scheduleId ? "PATCH" : "POST";
    const r = await api(url, { method, body: JSON.stringify(payload) });
    toast(r.message || "Schedule saved.");
    resetScheduleForm();
    await loadBarangayModule("staff");
  } catch (err) {
    toast(err.message);
  }
});

$("#group-post-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const formData = new FormData(e.target);
    await api(`/api/groups/${activeGroupId}/posts`, { method: "POST", body: formData });
    e.target.reset();
    loadGroupPosts();
  } catch (err) {
    toast(err.message);
  }
});

$("#staff-clock-in")?.addEventListener("click", async () => {
  try {
    const note = $("#attendance-note-input")?.value.trim() || "";
    const r = await api("/api/staff/attendance", {
      method: "POST",
      body: JSON.stringify({ action: "in", note })
    });
    if ($("#attendance-note-input")) $("#attendance-note-input").value = "";
    toast(r.message);
    loadBarangayModule("staff");
  } catch (e) {
    toast(e.message);
  }
});

$("#staff-clock-out")?.addEventListener("click", async () => {
  try {
    const r = await api("/api/staff/attendance", {
      method: "POST",
      body: JSON.stringify({ action: "out" })
    });
    toast(r.message);
    loadBarangayModule("staff");
  } catch (e) {
    toast(e.message);
  }
});

(async function init() {
  try {
    const d = await api("/api/me");
    setUser(d.user);
  } catch (e) {
    setUser(null);
  }
})();

$("#sidebar-toggle")?.addEventListener("click", () => {
  document.body.classList.toggle("sidebar-collapsed");
});

$("#refresh-analytics")?.addEventListener("click", async () => {
  const b = $("#refresh-analytics");
  if (!b) return;
  b.disabled = true;
  b.textContent = "Loading...";
  try {
    await loadAdminAnalytics();
  } catch (e) {
    toast(e.message);
  } finally {
    b.disabled = false;
    b.textContent = "Refresh";
  }
});

$("#export-analytics")?.addEventListener("click", () => {
  if (!latestAdminAnalytics) {
    toast("No analytics data to export yet.");
    return;
  }
  const blob = new Blob([JSON.stringify(latestAdminAnalytics, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `barangay-admin-analytics-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast("Analytics exported as JSON.");
});

let activeManageGroupId = null;
async function renderGroupMembersModal() {
  if (!activeManageGroupId) return;
  const result = await api(`/api/groups/${activeManageGroupId}/members`);
  const modal = $("#manage-members-modal"), body = $("#manage-members-body");
  if (!modal || !body) return;
  body.innerHTML = `
    <h3>Members (${(result.members||[]).length})</h3>
    <div class="manage-member-list">${(result.members||[]).map(m => `
      <div class="manage-member-row"><div class="manage-member-info"><strong>${escapeHtml(m.full_name)}</strong><small>${m.moderator ? "Group admin" : "Member"}</small></div>
        ${Number(m.id) === Number(currentUser?.id) ? `<span class="muted">You</span>` : `${m.moderator ? `<span class="member-role">Admin</span>` : `<button type="button" class="secondary compact-action" data-promote-member="${m.id}">Make admin</button>`}<button type="button" class="danger compact-action" data-kick-member="${m.id}">Kick</button>`}
      </div>`).join("") || `<p class="muted">No members yet.</p>`}</div>
    <h3>Pending requests (${(result.requests||[]).length})</h3>
    <div class="manage-member-list">${(result.requests||[]).map(r => `
      <div class="manage-member-row"><div class="manage-member-info"><strong>${escapeHtml(r.full_name)}</strong><small>Wants to join</small></div><button type="button" class="primary compact-action" data-review-member="${r.id}" data-review-status="approved">Approve</button><button type="button" class="danger compact-action" data-review-member="${r.id}" data-review-status="rejected">Reject</button></div>`).join("") || `<p class="muted">No pending requests.</p>`}</div>`;
  modal.classList.remove("hidden");
}
document.addEventListener("click", async e => {
  if (e.target.closest("[data-close-manage-members]") || e.target.id === "manage-members-modal") { $("#manage-members-modal")?.classList.add("hidden"); return; }
  const promote=e.target.closest("[data-promote-member]"), kick=e.target.closest("[data-kick-member]"), review=e.target.closest("[data-review-member]");
  try {
    if (promote) { await api(`/api/groups/${activeManageGroupId}/moderators`, {method:"POST",body:JSON.stringify({user_id:Number(promote.dataset.promoteMember)})}); toast("Member promoted to group admin."); }
    else if (kick) { if (!window.confirm("Are you sure you want to remove this member?")) return; await api(`/api/groups/${activeManageGroupId}/members/${kick.dataset.kickMember}`, {method:"DELETE"}); toast("Member removed from the group."); }
    else if (review) { await api(`/api/groups/${activeManageGroupId}/membership/${review.dataset.reviewMember}`, {method:"POST",body:JSON.stringify({status:review.dataset.reviewStatus})}); toast(`Membership request ${review.dataset.reviewStatus}.`); }
    else return;
    await renderGroupMembersModal(); loadBarangayModule("groups");
  } catch(err) { toast(err.message); }
});

$("#group-search")?.addEventListener("input", () => {
  const query=( $("#group-search").value || "").toLowerCase();
  document.querySelectorAll("#groups-list article").forEach(card => card.classList.toggle("hidden", !card.textContent.toLowerCase().includes(query)));
});
$("#group-event-form")?.addEventListener("submit", async e=>{e.preventDefault();try{const payload=Object.fromEntries(new FormData(e.target));await api(`/api/groups/${activeGroupId}/events`,{method:"POST",body:JSON.stringify(payload)});e.target.reset();toast("Group event scheduled.");loadGroupPosts();}catch(err){toast(err.message);}});
document.addEventListener("click", async e=>{
 const history=e.target.closest("[data-toda-history]"); if(history){try{const r=await api(`/api/transport/${history.dataset.todaHistory}/history`);const lines=(r.history||[]).map(x=>`${x.recorded_at}: ${x.available_units}/${x.total_units} available; wait ${x.wait_minutes} min`).join("\n");window.alert(lines||"No history recorded yet.");}catch(err){toast(err.message);}return;}
 const reactComment=e.target.closest("[data-react-group-comment]"); if(reactComment){try{await api(`/api/groups/comments/${reactComment.dataset.reactGroupComment}/react`,{method:"POST",body:JSON.stringify({reaction:"like"})});toast("Comment reaction added.");loadGroupPosts();}catch(err){toast(err.message);}return;}
 const react=e.target.closest("[data-react-group-post]"); if(react){try{await api(`/api/groups/posts/${react.dataset.reactGroupPost}/react`,{method:"POST",body:JSON.stringify({reaction:"like"})});toast("Reaction added.");}catch(err){toast(err.message);}return;}
 const report=e.target.closest("[data-report-group-post]"); if(report){const reason=window.prompt("Why are you reporting this post?");if(reason){try{await api(`/api/groups/posts/${report.dataset.reportGroupPost}/report`,{method:"POST",body:JSON.stringify({reason})});toast("Report sent to moderators.");}catch(err){toast(err.message);}}return;}
});
window.addEventListener("pagehide", clearAyudaVerificationForm);


document.addEventListener("click", async e=>{
 const manage=e.target.closest("[data-manage-group]"); if(manage){try{activeManageGroupId=Number(manage.dataset.manageGroup);await renderGroupMembersModal();}catch(err){toast(err.message);}return;}
 const comment=e.target.closest("[data-comment-group-post]"); if(comment){const body=window.prompt("Write your comment:");if(body){try{await api(`/api/groups/${activeGroupId}/posts/${comment.dataset.commentGroupPost}/comments`,{method:"POST",body:JSON.stringify({body})});toast("Comment added.");loadGroupPosts();}catch(err){toast(err.message);}}return;}
 const updateT=e.target.closest("[data-update-toda]"); if(updateT){const available=window.prompt("Available units:");if(available===null)return;const total=window.prompt("Total units:");if(total===null)return;const wait=window.prompt("Estimated waiting time (minutes):","0");if(wait===null)return;const contact_name=window.prompt("TODA contact person (optional):")||"";const contact_phone=window.prompt("TODA contact number (optional):")||"";const routes=window.prompt("Routes / destinations (optional):")||"";try{const r=await api(`/api/transport/${updateT.dataset.updateToda}/availability`,{method:"PATCH",body:JSON.stringify({available_units:Number(available),total_units:Number(total),wait_minutes:Number(wait),contact_name,contact_phone,routes})});toast(r.message);loadBarangayModule("transport");}catch(err){toast(err.message);}return;}
});

document.addEventListener("visibilitychange", () => { if (document.hidden) clearAyudaVerificationForm(); });


document.addEventListener("click", async (e)=>{
 const review=e.target.closest("[data-review-group]"); if(review){try{const r=await api(`/api/admin/groups/${review.dataset.reviewGroup}/approval`,{method:"PATCH",body:JSON.stringify({status:review.dataset.groupStatus})});toast(r.message);loadBarangayModule("groups");}catch(err){toast(err.message);}return;}
 const expand=e.target.closest("[data-expand-announcement-image], [data-expand-group-image]"); if(expand){const modal=$("#announcement-image-modal"),img=$("#announcement-image-expanded");if(img)img.src=expand.dataset.expandAnnouncementImage || expand.dataset.expandGroupImage;modal?.classList.remove("hidden");return;}
 if(e.target.closest("[data-close-lightbox]") || e.target.id==="announcement-image-modal"){ $("#announcement-image-modal")?.classList.add("hidden");return;}
});

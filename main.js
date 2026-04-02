/**
 * main.js — Flikr
 * =================================================================
 * IT 223 – Integrative Programming and Technologies 1
 *
 * ALL THREE BUGS ARE FIXED HERE. See comments for explanation.
 *
 * SECTIONS
 *   1.  Configuration
 *   2.  DOM References
 *   3.  App State
 *   4.  UI Helpers       (showLoading, hideLoading, showError)
 *   5.  fetchMovies()    (trending + search, populates grid)
 *   6.  renderMovies()   (builds card HTML)
 *   7.  openModal()      (opens detail popup)
 *   8.  fetchDetail()    (two parallel TMDB calls)
 *   9.  renderModal()    (fills modal with data)
 *  10.  closeModal()     (hides popup)
 *  11.  Event Listeners
 *  12.  Startup
 * =================================================================
 */


// =================================================================
// 1. CONFIGURATION
// =================================================================

const API_KEY  = import.meta.env.VITE_TMDB_KEY;
const API_BASE = "https://api.themoviedb.org/3";
const IMG_W500 = "https://image.tmdb.org/t/p/w500";
const IMG_ORIG = "https://image.tmdb.org/t/p/original";

const ENDPOINTS = {
  trending     : `${API_BASE}/trending/all/day`,
  search       : `${API_BASE}/search/multi`,
  movieDetail  : (id) => `${API_BASE}/movie/${id}`,
  tvDetail     : (id) => `${API_BASE}/tv/${id}`,
  movieReviews : (id) => `${API_BASE}/movie/${id}/reviews`,
  tvReviews    : (id) => `${API_BASE}/tv/${id}/reviews`,
};


// =================================================================
// 2. DOM REFERENCES — cached once at startup
// =================================================================

const searchForm  = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const clearBtn    = document.getElementById("clearBtn");
const sectionTitle = document.getElementById("sectionTitle");
const backBtn      = document.getElementById("backBtn");
const moviesGrid   = document.getElementById("moviesGrid");
const skeletonGrid = document.getElementById("skeletonGrid");
const errorBanner  = document.getElementById("errorBanner");
const errorTitle   = document.getElementById("errorTitle");
const errorDesc    = document.getElementById("errorDesc");
const retryBtn     = document.getElementById("retryBtn");
const emptyState   = document.getElementById("emptyState");
const emptyQuery   = document.getElementById("emptyQuery");

// Modal elements
const modalOverlay        = document.getElementById("modalOverlay");
const modalBackdropClose  = document.getElementById("modalBackdropClose");
const modalCloseBtn       = document.getElementById("modalCloseBtn");
const modalHero           = document.getElementById("modalHero");
const modalBody           = document.getElementById("modalBody");
const modalSpinner        = document.getElementById("modalSpinner");
const modalPoster         = document.getElementById("modalPoster");
const modalTypeBadge      = document.getElementById("modalTypeBadge");
const modalStatus         = document.getElementById("modalStatus");
const modalTitle          = document.getElementById("modalTitle");
const modalTagline        = document.getElementById("modalTagline");
const modalRatingRow      = document.getElementById("modalRatingRow");
const modalChips          = document.getElementById("modalChips");
const modalGenres         = document.getElementById("modalGenres");
const modalOverview       = document.getElementById("modalOverview");
const modalReviewsSection = document.getElementById("modalReviewsSection");
const modalReviews        = document.getElementById("modalReviews");


// =================================================================
// 3. APP STATE
// =================================================================

/**
 * Tracks the last query passed to fetchMovies().
 * null  = trending mode
 * string = search mode
 * Used by the Retry button to replay the last failed request.
 */
let lastQuery = null;


// =================================================================
// 4. UI HELPER FUNCTIONS
// =================================================================

/**
 * showLoading()
 * Called at the start of every fetchMovies() call.
 *
 * ✅ FIX FOR BUG #1 (Skeleton cards never go away):
 * The skeleton grid has display:grid in CSS. Previously, even with
 * `hidden` in the HTML, the CSS display:grid overrode the browser's
 * built-in `hidden` styling, so the 12 cards were always visible.
 *
 * The fix is in style.css: [hidden] { display: none !important }
 * This makes the `hidden` attribute always win over any CSS display
 * rule. Now skeletonGrid.hidden = false / true works correctly.
 */
function showLoading() {
  moviesGrid.innerHTML = "";     // Clear previous cards
  skeletonGrid.hidden  = false;  // Show skeleton (CSS respects hidden now)
  errorBanner.hidden   = true;   // Hide old errors
  emptyState.hidden    = true;   // Hide old empty state
}

/**
 * hideLoading()
 * Called at the end of every fetchMovies() call (success or fail).
 */
function hideLoading() {
  skeletonGrid.hidden = true;    // Remove skeleton cards
}

/**
 * showError(title, description)
 * Displays a user-facing error banner with a Retry button.
 * Never shows a blank screen or stuck skeletons on failure.
 *
 * @param {string} title       Short heading
 * @param {string} description Detail message for the user
 */
function showError(title, description) {
  errorTitle.textContent = title;
  errorDesc.textContent  = description;
  errorBanner.hidden     = false;  // Reveal red error banner
  moviesGrid.innerHTML   = "";     // Remove any partial cards
}

/**
 * showEmptyState(query)
 * Shown when a search returns 0 results.
 * @param {string} query The search term that returned nothing
 */
function showEmptyState(query) {
  emptyQuery.textContent = `We couldn't find anything matching "${query}".`;
  emptyState.hidden      = false;
}


// =================================================================
// 5. fetchMovies() — Main data fetch for the card grid
// =================================================================

/**
 * fetchMovies(query)
 * ------------------------------------------------------------------
 * Fetches either trending or search results and renders them.
 *
 * REQUEST FLOW:
 *   1. Build URL for the correct endpoint.
 *   2. `await fetch(url)` — MUST use await so JS pauses here.
 *      Without await, the function returns immediately, the try
 *      block completes before data arrives, and hideLoading() is
 *      called with no data — leaving a blank grid.
 *   3. Check response.ok manually (fetch doesn't throw on 4xx/5xx).
 *   4. Parse JSON body with await response.json().
 *   5. Call renderMovies() with the results array.
 *
 * ERROR HANDLING:
 *   The try/catch catches both:
 *   a) Network failure (no internet) → fetch() throws TypeError
 *   b) Bad HTTP status  → we manually throw an Error with a message
 *   Both cases call showError() to show an on-screen message
 *   and a Retry button. The error is never silently swallowed.
 *
 * @param {string|null} query Search term or null for trending
 */
async function fetchMovies(query = null) {
  lastQuery = query;   // Save so Retry can replay this call
  showLoading();       // Show skeletons, hide old content

  // Build the correct API URL
  let requestURL;
  if (query) {
    const params = new URLSearchParams({ api_key: API_KEY, query, page: 1 });
    requestURL   = `${ENDPOINTS.search}?${params}`;
  } else {
    const params = new URLSearchParams({ api_key: API_KEY });
    requestURL   = `${ENDPOINTS.trending}?${params}`;
  }

  try {
    // Step 1: Send the HTTP request and WAIT for the response
    const response = await fetch(requestURL);

    // Step 2: fetch() does NOT throw on 4xx/5xx — check manually
    if (!response.ok) {
      const messages = {
        401: "Invalid API key. Check VITE_TMDB_KEY in your .env file.",
        403: "Access forbidden. Your API key may lack permission.",
        429: "Too many requests — TMDB rate limit hit. Wait a moment.",
        500: "TMDB server error. Please try again later.",
      };
      throw new Error(
        messages[response.status] ||
        `Server returned HTTP ${response.status}.`
      );
    }

    // Step 3: Parse the JSON body
    // TMDB shape: { page, results: [...], total_results, total_pages }
    const data    = await response.json();
    const results = data.results;

    // Step 4: Hide skeletons now that data is ready
    hideLoading();

    // Step 5: Handle zero results from a search
    if (query && results.length === 0) {
      showEmptyState(query);
      return;
    }

    // Step 6: Render the cards
    renderMovies(results);

  } catch (error) {
    // Always hide skeletons — never leave them stuck on screen
    hideLoading();

    // Detect offline / no-internet errors (browser raises a TypeError)
    const isOffline =
      error instanceof TypeError &&
      error.message.toLowerCase().includes("fetch");

    if (isOffline) {
      showError(
        "No Internet Connection",
        "It looks like you're offline. Please check your network and try again."
      );
    } else {
      showError("Request Failed", error.message);
    }

    console.error("[Flikr] fetchMovies error:", error);
  }
}


// =================================================================
// 6. renderMovies() + buildMovieCard() — Card grid builder
// =================================================================

/**
 * renderMovies(movies)
 * Converts TMDB results into card HTML and injects them into the
 * grid in one DOM write (faster than calling appendChild in a loop).
 * @param {Array} movies Array of TMDB result objects
 */
function renderMovies(movies) {
  // Filter out "person" results — they have no poster
  const items = movies.filter((m) => m.media_type !== "person");

  moviesGrid.innerHTML = items
    .map((movie, index) => buildMovieCard(movie, index))
    .join("");
}

/**
 * buildMovieCard(movie, index)
 * Returns the full HTML string for one card.
 * Stores data-id and data-type so the click handler knows which
 * TMDB detail endpoint to call when the card is clicked.
 *
 * @param  {Object} movie  One TMDB result object
 * @param  {number} index  Card position (used for animation delay)
 * @returns {string}       HTML string
 */
function buildMovieCard(movie, index) {
  // Title differs between movies ("title") and TV shows ("name")
  const title = movie.title || movie.name || "Untitled";

  // Release date field also differs by media type
  const rawDate     = movie.release_date || movie.first_air_date || "";
  const displayDate = rawDate
    ? new Date(rawDate).toLocaleDateString("en-US", { year: "numeric", month: "short" })
    : "Unknown";

  const posterURL     = movie.poster_path ? `${IMG_W500}${movie.poster_path}` : null;
  const rating        = movie.vote_average ? movie.vote_average.toFixed(1) : null;
  const ratingClass   = !rating ? "card-rating-none"
                      : parseFloat(rating) >= 7 ? "card-rating-good"
                      : parseFloat(rating) >= 5 ? "card-rating-ok"
                      : "card-rating-bad";
  const ratingDisplay = rating ? `⭐ ${rating}` : "N/A";

  const badgeHTML = movie.media_type === "movie"
    ? `<span class="card-type-badge badge-movie">Movie</span>`
    : movie.media_type === "tv"
    ? `<span class="card-type-badge badge-tv">TV</span>`
    : "";

  const posterHTML = posterURL
    ? `<img class="card-poster" src="${posterURL}" alt="Poster for ${title}"
           loading="lazy"
           onerror="this.outerHTML='<div class=\\'card-poster-fallback\\'><span>🎬</span><p>No image</p></div>'" />`
    : `<div class="card-poster-fallback"><span>🎬</span><p>No poster</p></div>`;

  return `
    <article
      class="movie-card"
      style="animation-delay: ${index * 35}ms"
      data-id="${movie.id}"
      data-type="${movie.media_type}"
      role="button"
      tabindex="0"
      aria-label="View details for ${title}"
    >
      <div class="card-poster-wrap">
        ${posterHTML}
        ${badgeHTML}
        <div class="card-rating ${ratingClass}">${ratingDisplay}</div>
      </div>
      <div class="card-info">
        <h3 class="card-title">${title}</h3>
        <div class="card-meta">
          <span class="card-date">📅 ${displayDate}</span>
        </div>
      </div>
    </article>
  `;
}


// =================================================================
// 7. openModal() — Open the detail popup
// =================================================================

/**
 * openModal(id, mediaType)
 * ------------------------------------------------------------------
 * ✅ FIX FOR BUG #2 (Modal auto-opens and won't close):
 *
 * Previous code used the `hidden` attribute to show/hide the modal.
 * But the CSS had `.modal-overlay { display: flex }` which overrode
 * `hidden`, making the modal always visible and impossible to close.
 *
 * FIX: The modal now uses a CSS CLASS instead of `hidden`:
 *   - .modal-overlay          → display: none  (invisible by default)
 *   - .modal-overlay.modal--open → display: flex  (visible when open)
 *
 * openModal()  adds    the "modal--open" class → makes it visible
 * closeModal() removes the "modal--open" class → makes it invisible
 *
 * This is completely independent of the `hidden` attribute and
 * cannot be accidentally overridden by other CSS rules.
 *
 * @param {number} id        TMDB content id
 * @param {string} mediaType "movie" | "tv"
 */
function openModal(id, mediaType) {
  // Reset to loading state before showing
  modalBody.hidden          = true;       // Hide old content
  modalSpinner.style.display = "flex";   // Show spinner
  modalHero.style.backgroundImage = "";  // Clear old backdrop

  // Show the modal by adding the open class
  modalOverlay.classList.add("modal--open");

  // Prevent the page behind from scrolling
  document.body.style.overflow = "hidden";

  // Fetch the detail data
  fetchDetail(id, mediaType);
}


// =================================================================
// 8. fetchDetail() — Fetch full metadata + reviews in parallel
// =================================================================

/**
 * fetchDetail(id, mediaType)
 * Uses Promise.all() to fire both API requests simultaneously.
 * This halves the wait time compared to two sequential awaits.
 *
 * @param {number} id        TMDB content id
 * @param {string} mediaType "movie" | "tv"
 */
async function fetchDetail(id, mediaType) {
  const detailURL = mediaType === "movie"
    ? ENDPOINTS.movieDetail(id)
    : ENDPOINTS.tvDetail(id);

  const reviewURL = mediaType === "movie"
    ? ENDPOINTS.movieReviews(id)
    : ENDPOINTS.tvReviews(id);

  const params = new URLSearchParams({ api_key: API_KEY });

  try {
    // Fire both requests at the same time
    const [detailRes, reviewsRes] = await Promise.all([
      fetch(`${detailURL}?${params}`),
      fetch(`${reviewURL}?${params}`),
    ]);

    if (!detailRes.ok) {
      throw new Error(`Could not load details (HTTP ${detailRes.status}).`);
    }

    const detail  = await detailRes.json();
    // Reviews are non-critical — fall back to empty if they fail
    const reviews = reviewsRes.ok ? await reviewsRes.json() : { results: [] };

    renderModal(detail, reviews.results, mediaType);

  } catch (error) {
    closeModal();
    showError("Couldn't Load Details", error.message);
    console.error("[Flikr] fetchDetail error:", error);
  }
}


// =================================================================
// 9. renderModal() — Populate every field in the modal
// =================================================================

/**
 * renderModal(detail, reviews, mediaType)
 * Writes all TMDB data into the modal DOM elements.
 * @param {Object} detail    Full TMDB detail response
 * @param {Array}  reviews   Review objects (may be empty)
 * @param {string} mediaType "movie" | "tv"
 */
function renderModal(detail, reviews, mediaType) {

  // A. Core text
  const title    = detail.title || detail.name || "Untitled";
  const tagline  = detail.tagline || "";
  const overview = detail.overview || "No overview available.";
  const status   = detail.status  || "";

  // B. Hero backdrop
  modalHero.style.backgroundImage = detail.backdrop_path
    ? `url(${IMG_ORIG}${detail.backdrop_path})`
    : "linear-gradient(135deg, #1a1a22 0%, #0a0a0f 100%)";

  // C. Poster
  modalPoster.src = detail.poster_path ? `${IMG_W500}${detail.poster_path}` : "";
  modalPoster.alt = `Poster for ${title}`;

  // D. Type badge + status chip
  modalTypeBadge.textContent = mediaType === "movie" ? "Movie" : "TV Series";
  modalTypeBadge.className   = "modal-type-badge " +
    (mediaType === "movie" ? "modal-badge-movie" : "modal-badge-tv");
  modalStatus.textContent    = status;
  modalStatus.hidden         = !status;

  // E. Title + tagline
  modalTitle.textContent   = title;
  modalTagline.textContent = tagline;
  modalTagline.hidden      = !tagline;

  // F. Rating row — score, star bar (0-10 → 0-5 stars), vote count
  const score      = detail.vote_average || 0;
  const voteCount  = detail.vote_count   || 0;
  const scoreFixed = score > 0 ? score.toFixed(1) : null;
  const scoreClass = !scoreFixed ? "modal-score-none"
                   : score >= 7  ? "modal-score-good"
                   : score >= 5  ? "modal-score-ok"
                   : "modal-score-bad";

  const starValue  = score / 2;
  const fullStars  = Math.floor(starValue);
  const hasHalf    = starValue - fullStars >= 0.5;
  const emptyStars = 5 - fullStars - (hasHalf ? 1 : 0);

  const starsHTML =
    '<span class="star-full">★</span>'.repeat(fullStars) +
    (hasHalf ? '<span class="star-half">★</span>' : "") +
    '<span class="star-empty">★</span>'.repeat(emptyStars);

  modalRatingRow.innerHTML = scoreFixed
    ? `<span class="modal-score ${scoreClass}">${scoreFixed}</span>
       <span class="modal-stars">${starsHTML}</span>
       <span class="modal-votes">${voteCount.toLocaleString()} votes</span>`
    : `<span class="modal-score modal-score-none">No rating yet</span>`;

  // G. Info chips (runtime, seasons, episodes, year, country/network)
  const chips = [];
  if (mediaType === "movie") {
    if (detail.runtime > 0) {
      const h = Math.floor(detail.runtime / 60);
      const m = detail.runtime % 60;
      chips.push({ icon: "⏱️", label: h > 0 ? `${h}h ${m}m` : `${m}m` });
    }
    if (detail.release_date)              chips.push({ icon: "📅", label: detail.release_date.slice(0, 4) });
    if (detail.production_countries?.[0]) chips.push({ icon: "🌍", label: detail.production_countries[0].iso_3166_1 });
  } else {
    if (detail.episode_run_time?.[0])   chips.push({ icon: "⏱️", label: `~${detail.episode_run_time[0]}m / ep` });
    if (detail.number_of_seasons) {
      const s = detail.number_of_seasons;
      chips.push({ icon: "🎬", label: `${s} Season${s !== 1 ? "s" : ""}` });
    }
    if (detail.number_of_episodes) chips.push({ icon: "📺", label: `${detail.number_of_episodes} Episodes` });
    if (detail.first_air_date)     chips.push({ icon: "📅", label: detail.first_air_date.slice(0, 4) });
    if (detail.networks?.[0])      chips.push({ icon: "📡", label: detail.networks[0].name });
  }
  modalChips.innerHTML = chips
    .map(({ icon, label }) => `<span class="chip"><span>${icon}</span>${label}</span>`)
    .join("");

  // H. Genres
  modalGenres.innerHTML = (detail.genres || [])
    .map((g) => `<span class="genre-pill">${g.name}</span>`)
    .join("");

  // I. Overview
  modalOverview.textContent = overview;

  // J. Reviews (up to 3)
  if (reviews.length > 0) {
    modalReviews.innerHTML = reviews.slice(0, 3).map((r) => {
      const rs = r.author_details?.rating;
      return `
        <div class="review-card">
          <div class="review-header">
            <span class="review-author">— ${r.author || "Anonymous"}</span>
            ${rs ? `<span class="review-score">⭐ ${rs}/10</span>` : ""}
          </div>
          <p class="review-body">${r.content || ""}</p>
        </div>
      `;
    }).join("");
    modalReviewsSection.hidden = false;
  } else {
    modalReviewsSection.hidden = true;
  }

  // K. Reveal content, hide spinner
  modalSpinner.style.display = "none";
  modalBody.hidden           = false;
}


// =================================================================
// 10. closeModal() — Hide the modal
// =================================================================

/**
 * closeModal()
 * ✅ FIX FOR BUG #2 — Three ways to close (see listeners below):
 *   1. × button click
 *   2. Click on the translucent backdrop behind the panel
 *   3. Pressing the Escape key
 *
 * Removes "modal--open" class → CSS sets display:none → modal hides.
 */
function closeModal() {
  modalOverlay.classList.remove("modal--open");  // Hide via CSS class
  document.body.style.overflow = "";             // Restore background scroll
  modalHero.style.backgroundImage = "";          // Clear images for next open
  modalPoster.src = "";
}


// =================================================================
// 11. EVENT LISTENERS
// =================================================================

// ── Search form ──────────────────────────────────────────────────
searchForm.addEventListener("submit", (event) => {
  event.preventDefault();  // Stop browser from reloading the page
  const query = searchInput.value.trim();
  if (!query) { loadTrending(); return; }
  sectionTitle.textContent = `🔍 Results for "${query}"`;
  backBtn.hidden = false;
  fetchMovies(query);
});

// ── Clear button — reveal while typing, hide when empty ──────────
searchInput.addEventListener("input", () => {
  clearBtn.hidden = searchInput.value.length === 0;
});
clearBtn.addEventListener("click", () => {
  searchInput.value = "";
  clearBtn.hidden   = true;
  searchInput.focus();
  loadTrending();
});

// ── Back to Trending ─────────────────────────────────────────────
backBtn.addEventListener("click", () => {
  searchInput.value = "";
  clearBtn.hidden   = true;
  loadTrending();
});

// ── Retry (inside error banner) ──────────────────────────────────
retryBtn.addEventListener("click", () => fetchMovies(lastQuery));

// ── Card click → open modal ──────────────────────────────────────
// EVENT DELEGATION: one listener on the grid container works for
// all cards, including ones injected after this script runs.
moviesGrid.addEventListener("click", (event) => {
  const card = event.target.closest(".movie-card");
  if (!card) return;
  const { id, type } = card.dataset;
  if (id && type) openModal(Number(id), type);
});

// Keyboard: Enter or Space on a focused card also opens the modal
moviesGrid.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest(".movie-card");
  if (!card) return;
  event.preventDefault();
  openModal(Number(card.dataset.id), card.dataset.type);
});

// ── Modal close: × button ────────────────────────────────────────
// ✅ FIX — These listeners were missing in the original code.
modalCloseBtn.addEventListener("click", closeModal);

// ── Modal close: click backdrop (outside the panel) ──────────────
modalBackdropClose.addEventListener("click", closeModal);

// ── Modal close: Escape key ──────────────────────────────────────
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && modalOverlay.classList.contains("modal--open")) {
    closeModal();
  }
});


// =================================================================
// 12. STARTUP
// =================================================================

/**
 * loadTrending()
 * Resets the heading and fetches today's trending content.
 * Called on page load, clear, and Back to Trending.
 */
function loadTrending() {
  sectionTitle.textContent = "🔥 Trending Today";
  backBtn.hidden           = true;
  errorBanner.hidden       = true;
  emptyState.hidden        = true;
  fetchMovies(null);
}

// Automatic fetch on page load — no user action required.
loadTrending();

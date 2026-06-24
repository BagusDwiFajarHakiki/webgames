// State Management
let appState = {
  cart: [], // Stores game objects
  rules: [], // Loaded from rekomendasi_game.json
  selectedGenre: 'all',
  searchQuery: '',
  activePage: 'store',
  carouselGames: [],
  currentSlideIndex: 0,
  carouselInterval: null
};

// Helper: Format Price to Rupiah
function formatPrice(price) {
  if (price === 0) return 'Gratis';
  return 'Rp ' + price.toLocaleString('id-ID');
}

// Helper: Find game by name in the dataset
function findGameByName(name) {
  return gamesData.find(g => g.name.toLowerCase() === name.toLowerCase());
}

// Helper: Find game by ID in the dataset
function findGameById(id) {
  return gamesData.find(g => g.id === id);
}

// Global Image Fallback Handler
function handleImageError(img, name) {
  img.style.display = 'none';
  
  // Clean up any existing fallbacks in the same parent
  const existingFallback = img.parentElement.querySelector('.game-img-fallback');
  if (existingFallback) {
    existingFallback.remove();
  }
  
  const fallback = document.createElement('div');
  fallback.className = 'game-img-fallback';
  fallback.innerHTML = `<span>${name}</span>`;
  
  // Handle layout adjustments based on image target
  if (img.classList.contains('game-card-img') || img.classList.contains('featured-img') || img.classList.contains('detail-banner-img')) {
    fallback.style.position = 'absolute';
    fallback.style.top = '0';
    fallback.style.left = '0';
    fallback.style.width = '100%';
    fallback.style.height = '100%';
    fallback.style.display = 'flex';
  } else if (img.classList.contains('modal-header-img')) {
    fallback.style.width = '100%';
    fallback.style.height = '240px';
    fallback.style.display = 'flex';
    fallback.style.fontSize = '24px';
  } else if (img.classList.contains('rec-card-img')) {
    fallback.style.position = 'absolute';
    fallback.style.top = '0';
    fallback.style.left = '0';
    fallback.style.width = '100%';
    fallback.style.height = '100%';
    fallback.style.display = 'flex';
  } else if (img.classList.contains('cart-item-img')) {
    fallback.style.width = '80px';
    fallback.style.height = '45px';
    fallback.style.display = 'flex';
    fallback.style.fontSize = '9px';
    fallback.style.padding = '4px';
    fallback.style.borderRadius = '3px';
  } else {
    fallback.style.width = '100%';
    fallback.style.height = '100%';
    fallback.style.display = 'flex';
  }
  
  img.parentElement.appendChild(fallback);
}

// -------------------------------------------------------------
// APRIORI RULES PARSER & NORMALIZER
// -------------------------------------------------------------

// Name mapping to fix mismatch between Google Colab strings and local database names
const gameNameMapping = {
  "counter-strike global offensive": "Counter-Strike Global Offensive (CS:GO)",
  "garry\\s mod": "Garry's Mod",
  "garry\\'s mod": "Garry's Mod",
  "garry's mod": "Garry's Mod",
  "garrys mod": "Garry's Mod",
  "garry\s mod": "Garry's Mod",
  "civilization v": "Sid Meier's Civilization V",
  "sid meier's civilization v": "Sid Meier's Civilization V",
  "skyrim": "The Elder Scrolls V Skyrim"
};

function normalizeGameName(name) {
  if (!name) return "";
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();
  
  if (gameNameMapping[lower]) {
    return gameNameMapping[lower];
  }
  
  // Regex catch-alls
  if (lower.includes("garry") && (lower.includes("mod") || lower.includes("s"))) {
    return "Garry's Mod";
  }
  if (lower === "counter-strike global offensive" || lower === "cs:go" || lower === "csgo") {
    return "Counter-Strike Global Offensive (CS:GO)";
  }
  if (lower.includes("civilization v")) {
    return "Sid Meier's Civilization V";
  }
  if (lower.includes("skyrim")) {
    return "The Elder Scrolls V Skyrim";
  }
  
  // Find case-insensitive match in our games list
  const match = gamesData.find(g => g.name.toLowerCase() === lower);
  return match ? match.name : trimmed;
}

// Helper: Clean up frozenset or bracket notations from python/pandas export
function cleanFrozensetString(str) {
  if (typeof str !== 'string') return str;
  let cleaned = str.replace(/frozenset\(\{/g, '').replace(/}\)/g, '');
  cleaned = cleaned.replace(/[\[\]\{\}\'\"]/g, '');
  return cleaned;
}

// Process and clean up the loaded rules
function processLoadedRules(rulesArray) {
  return rulesArray.map(rule => {
    // 1. Process antecedents
    let antecedents = [];
    if (Array.isArray(rule.antecedents)) {
      antecedents = rule.antecedents.map(normalizeGameName);
    } else if (typeof rule.antecedents === 'string') {
      const cleaned = cleanFrozensetString(rule.antecedents);
      antecedents = cleaned.split(',').map(item => normalizeGameName(item.trim())).filter(Boolean);
    }
    
    // 2. Process consequents
    let consequents = [];
    if (Array.isArray(rule.consequents)) {
      consequents = rule.consequents.map(normalizeGameName);
    } else if (typeof rule.consequents === 'string') {
      const cleaned = cleanFrozensetString(rule.consequents);
      consequents = cleaned.split(',').map(item => normalizeGameName(item.trim())).filter(Boolean);
    }
    
    // 3. Keep metrics
    return {
      antecedents: antecedents,
      consequents: consequents,
      support: rule.support !== undefined ? parseFloat(rule.support) : 0.0,
      confidence: rule.confidence !== undefined ? parseFloat(rule.confidence) : 0.0,
      lift: rule.lift !== undefined ? parseFloat(rule.lift) : 0.0
    };
  }).filter(rule => rule.antecedents.length > 0 && rule.consequents.length > 0);
}

// -------------------------------------------------------------
// APRIORI RECOMMENDATION ENGINE
// -------------------------------------------------------------

/**
 * Get recommendations using Apriori association rules.
 * @param {Array<string>} itemNames - List of game names (e.g. current cart items or viewed game)
 * @returns {Array<object>} Recommended games with metrics, sorted by Lift and Confidence
 */
function getAprioriRecommendations(itemNames) {
  if (!appState.rules || appState.rules.length === 0) return [];
  
  const recommendationsMap = {};
  
  appState.rules.forEach(rule => {
    // Antecedents must be a subset of the input itemNames
    const isSubset = rule.antecedents.every(antecedent => 
      itemNames.some(itemName => itemName.toLowerCase() === antecedent.toLowerCase())
    );
    
    if (isSubset) {
      rule.consequents.forEach(consequent => {
        // Skip if the user already has this item in the input list
        const alreadyInList = itemNames.some(itemName => itemName.toLowerCase() === consequent.toLowerCase());
        if (alreadyInList) return;
        
        const gameObj = findGameByName(consequent);
        if (!gameObj) return; // Skip if game metadata is missing
        
        // Save recommendation or update if a stronger rule applies
        if (!recommendationsMap[consequent]) {
          recommendationsMap[consequent] = {
            game: gameObj,
            support: rule.support,
            confidence: rule.confidence,
            lift: rule.lift,
            matchedRule: rule
          };
        } else {
          // Keep the recommendation with the highest lift
          if (rule.lift > recommendationsMap[consequent].lift) {
            recommendationsMap[consequent].support = rule.support;
            recommendationsMap[consequent].confidence = rule.confidence;
            recommendationsMap[consequent].lift = rule.lift;
            recommendationsMap[consequent].matchedRule = rule;
          }
        }
      });
    }
  });
  
  // Sort by Lift (descending) then Confidence (descending)
  return Object.values(recommendationsMap).sort((a, b) => b.lift - a.lift || b.confidence - a.confidence);
}

// -------------------------------------------------------------
// UI RENDERING FUNCTIONS
// -------------------------------------------------------------

// Render Store Catalog
function renderStoreCatalog() {
  const container = document.getElementById('games-grid-container');
  container.innerHTML = '';
  
  const filtered = gamesData.filter(game => {
    const matchesSearch = game.name.toLowerCase().includes(appState.searchQuery.toLowerCase()) || 
                          game.description.toLowerCase().includes(appState.searchQuery.toLowerCase());
    const matchesGenre = appState.selectedGenre === 'all' || game.genres.includes(appState.selectedGenre);
    return matchesSearch && matchesGenre;
  });
  
  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1; background-color: var(--bg-card); border-radius: var(--border-radius); padding: 40px;">
        <i class="fa-solid fa-face-frown" style="font-size: 40px; color: var(--color-text-muted);"></i>
        <p>Game tidak ditemukan. Coba pencarian atau genre lain.</p>
      </div>
    `;
    return;
  }
  
  filtered.forEach(game => {
    const card = document.createElement('div');
    card.className = 'game-card';
    card.onclick = () => openGameDetailModal(game.id);
    
    const gameStars = (parseInt(game.rating) / 20).toFixed(1);
    
    card.innerHTML = `
      <div class="game-card-img-wrapper">
        <img src="${game.image}" alt="${game.name}" class="game-card-img" loading="lazy" onerror="handleImageError(this, this.alt)">
      </div>
      <div class="game-card-content">
        <h3 class="game-card-title">${game.name}</h3>
        <div class="game-card-genres">
          ${game.genres.map(g => `<span class="game-card-genre">${g}</span>`).join('')}
        </div>
        <div class="game-card-footer">
          <span class="game-card-price">${formatPrice(game.price)}</span>
          <span style="color: var(--color-accent); font-size: 13px; font-weight: 700; display: flex; align-items: center; gap: 3px;">
            <i class="fa-solid fa-star"></i> ${gameStars}
          </span>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}


// Get a random selection of 3 games from rules
function selectPopularGamesFromRules() {
  const rulesGamesSet = new Set();
  
  appState.rules.forEach(rule => {
    if (rule.antecedents) {
      rule.antecedents.forEach(name => {
        const game = findGameByName(name);
        if (game) rulesGamesSet.add(game);
      });
    }
    if (rule.consequents) {
      rule.consequents.forEach(name => {
        const game = findGameByName(name);
        if (game) rulesGamesSet.add(game);
      });
    }
  });

  let popularList = Array.from(rulesGamesSet);

  // If there are less than 3 games in rules, fill it up from all games
  if (popularList.length < 3) {
    const allGamesShuffled = [...gamesData].sort(() => 0.5 - Math.random());
    for (const g of allGamesShuffled) {
      if (!popularList.some(pg => pg.id === g.id)) {
        popularList.push(g);
      }
      if (popularList.length >= 3) break;
    }
  }

  // Shuffle and pick 3 games
  popularList.sort(() => 0.5 - Math.random());
  return popularList.slice(0, 3);
}

// Inisialisasi Carousel Populer
function initPopularCarousel() {
  appState.carouselGames = selectPopularGamesFromRules();
  appState.currentSlideIndex = 0;
  
  renderPopularCarousel();
  startCarouselAutoplay();
}

// Render the popular games sliding carousel inside #carousel-container
function renderPopularCarousel() {
  const container = document.getElementById('carousel-container');
  if (!container || !appState.carouselGames || appState.carouselGames.length === 0) return;

  // Build the track slider HTML
  let trackHtml = '<div class="carousel-track" id="carousel-track">';
  
  appState.carouselGames.forEach((game) => {
    const isInCart = appState.cart.some(item => item.id === game.id);
    const cartButton = isInCart
      ? `<button class="btn-primary" style="background: var(--bg-hover); border: 1px solid var(--color-green);" onclick="event.stopPropagation(); toggleCart('${game.id}')"><i class="fa-solid fa-check"></i> Di Keranjang</button>`
      : `<button class="btn-primary" onclick="event.stopPropagation(); toggleCart('${game.id}')"><i class="fa-solid fa-cart-plus"></i> Tambah ke Keranjang</button>`;

    trackHtml += `
      <div class="carousel-slide" onclick="openGameDetailModal('${game.id}')" style="cursor: pointer;">
        <div class="featured-img-wrapper">
          <img src="${game.image}" alt="${game.name}" class="featured-img" onerror="handleImageError(this, this.alt)">
        </div>
        <div class="featured-content">
          <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
            <span class="featured-badge" style="color: var(--color-accent); font-weight: 800;"><i class="fa-solid fa-fire"></i> Game Populer</span>
            <span style="color: var(--color-accent); font-size: 14px; font-weight: 800; display: flex; align-items: center; gap: 4px;">
              <i class="fa-solid fa-star"></i> ${(parseInt(game.rating) / 20).toFixed(1)}
            </span>
          </div>
          <h2 class="featured-title">${game.name}</h2>
          <p class="featured-desc">${game.description}</p>
          <div class="featured-footer">
            <span class="featured-price">${formatPrice(game.price)}</span>
            <div style="display: flex; gap: 10px;">
              <button class="btn-secondary" onclick="event.stopPropagation(); openGameDetailModal('${game.id}')">Info Selengkapnya</button>
              ${cartButton}
            </div>
          </div>
        </div>
      </div>
    `;
  });
  trackHtml += '</div>';

  // Build the dots indicator HTML
  let dotsHtml = '<div class="carousel-dots" id="carousel-dots">';
  appState.carouselGames.forEach((_, idx) => {
    const activeClass = idx === appState.currentSlideIndex ? 'active' : '';
    dotsHtml += `<button class="carousel-dot ${activeClass}" onclick="event.stopPropagation(); handleDotClick(${idx})" aria-label="Go to slide ${idx + 1}"></button>`;
  });
  dotsHtml += '</div>';

  container.innerHTML = trackHtml + dotsHtml;

  // Align the slide initially
  updateCarouselSlidePosition();
}

function updateCarouselSlidePosition() {
  const track = document.getElementById('carousel-track');
  if (track) {
    track.style.transform = `translateX(-${appState.currentSlideIndex * 100}%)`;
  }
  
  // Update active dot classes
  const dots = document.querySelectorAll('.carousel-dot');
  dots.forEach((dot, idx) => {
    if (idx === appState.currentSlideIndex) {
      dot.classList.add('active');
    } else {
      dot.classList.remove('active');
    }
  });
}

function handleDotClick(index) {
  appState.currentSlideIndex = index;
  updateCarouselSlidePosition();
  
  // Reset Autoplay to prevent instant slide changes after click
  startCarouselAutoplay();
}

function startCarouselAutoplay() {
  // Clear any existing timer
  if (appState.carouselInterval) {
    clearInterval(appState.carouselInterval);
  }
  
  appState.carouselInterval = setInterval(() => {
    if (appState.carouselGames && appState.carouselGames.length > 0) {
      appState.currentSlideIndex = (appState.currentSlideIndex + 1) % appState.carouselGames.length;
      updateCarouselSlidePosition();
    }
  }, 5000);
}

// Render Genre Filters
function renderGenreFilters() {
  const container = document.getElementById('genre-filters-container');
  
  // Extract all unique genres
  const genresSet = new Set();
  gamesData.forEach(game => game.genres.forEach(g => genresSet.add(g)));
  const sortedGenres = Array.from(genresSet).sort();
  
  // Keep the 'Semua Genre' badge and append the rest
  container.innerHTML = `<div class="genre-badge ${appState.selectedGenre === 'all' ? 'active' : ''}" data-genre="all">Semua Genre</div>`;
  
  sortedGenres.forEach(genre => {
    const badge = document.createElement('div');
    badge.className = `genre-badge ${appState.selectedGenre === genre ? 'active' : ''}`;
    badge.dataset.genre = genre;
    badge.textContent = genre;
    badge.onclick = () => {
      document.querySelectorAll('.genre-badge').forEach(b => b.classList.remove('active'));
      badge.classList.add('active');
      appState.selectedGenre = genre;
      renderStoreCatalog();
    };
    container.appendChild(badge);
  });
  
  // Attach event click to 'Semua Genre'
  container.firstChild.onclick = (e) => {
    document.querySelectorAll('.genre-badge').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');
    appState.selectedGenre = 'all';
    renderStoreCatalog();
  };
}

// Render Shopping Cart Drawer
function renderCart() {
  const badge = document.getElementById('cart-badge-count');
  badge.textContent = appState.cart.length;
  
  const itemsContainer = document.getElementById('cart-items-container');
  const totalPriceLabel = document.getElementById('cart-total-price');
  itemsContainer.innerHTML = '';
  
  if (appState.cart.length === 0) {
    itemsContainer.innerHTML = `
      <div class="cart-drawer-empty">
        <i class="fa-solid fa-cart-shopping"></i>
        <p>Keranjang Anda kosong.</p>
      </div>
    `;
    totalPriceLabel.textContent = 'Rp 0';
    return;
  }
  
  let total = 0;
  appState.cart.forEach(game => {
    total += game.price;
    const itemEl = document.createElement('div');
    itemEl.className = 'cart-item';
    itemEl.innerHTML = `
      <div style="position:relative; width:80px; height:45px; flex-shrink:0; background:#121921; border-radius:3px; overflow:hidden;">
        <img src="${game.image}" alt="${game.name}" class="cart-item-img" style="width:100%; height:100%; object-fit:cover;" onerror="handleImageError(this, this.alt)">
      </div>
      <div class="cart-item-info">
        <span class="cart-item-title">${game.name}</span>
        <span class="cart-item-price">${formatPrice(game.price)}</span>
      </div>
      <button class="cart-item-remove" onclick="toggleCart('${game.id}')">
        <i class="fa-solid fa-trash"></i>
      </button>
    `;
    itemsContainer.appendChild(itemEl);
  });
  
  totalPriceLabel.textContent = formatPrice(total);
}


// Add/Remove item from Cart
function toggleCart(gameId) {
  const game = findGameById(gameId);
  if (!game) return;
  
  const index = appState.cart.findIndex(item => item.id === gameId);
  if (index > -1) {
    appState.cart.splice(index, 1);
  } else {
    appState.cart.push(game);
  }
  
  renderCart();
  renderStoreCatalog();
  renderPopularCarousel();
  updateModalActionBtn(gameId);
}


// Generate realistic reviews dynamically based on game metadata
function generateReviewsForGame(game) {
  const reviewerNames = [
    "IndoGamer99", "PixelSlayer", "RajaFps", "SultanGaming", "BocilKematian",
    "CasualPlayer", "ProGamerID", "WibuSenpai", "RamenLover", "TechGeek",
    "GamerSantuy", "MabarKuy", "Chronos", "Zephyr", "Aegis"
  ];
  
  const reviewTemplates = {
    "Action": [
      "Gameplay penuh aksi yang sangat memacu adrenalin. Kontrolnya responsif dan grafisnya luar biasa.",
      "Sangat seru dimainkan! Efek pertempurannya terasa sangat memuaskan dan menantang.",
      "Rekomendasi banget untuk penyuka tantangan. Setiap detiknya penuh ketegangan."
    ],
    "RPG": [
      "Dunia game yang sangat luas dengan cerita mendalam. Karakter-karakternya ditulis dengan sangat baik.",
      "Mekanik RPG yang solid dan kebebasan bermain yang luar biasa. Sangat adiktif!",
      "Visualnya memukau dan musik latarnya membuat atmosfer game ini sangat hidup."
    ],
    "Strategy": [
      "Mekanik strategi yang mendalam dan menuntut taktik cerdas. Sangat memuaskan saat menang.",
      "Game yang menguras otak tapi bikin ketagihan. Sangat direkomendasikan untuk penyuka strategi.",
      "Komunitasnya masih aktif dan update gamenya selalu menarik. 10/10."
    ],
    "Sandbox": [
      "Kebebasan berkreasi tanpa batas! Game terbaik untuk mengisi waktu luang secara kreatif.",
      "Sangat adiktif, saya bisa menghabiskan waktu berjam-jam hanya untuk membangun sesuatu di sini.",
      "Gameplay santai tapi menawarkan kemungkinan tak terbatas. Keren banget!"
    ],
    "Puzzle": [
      "Desain level puzzle yang sangat jenius dan menantang logika. Sangat memuaskan saat terpecahkan.",
      "Cerita dan atmosfernya dikemas secara brilian untuk sebuah game puzzle.",
      "Menyenangkan, menantang, dan membuat Anda merasa pintar setelah menyelesaikannya."
    ],
    "Free to Play": [
      "Gratis tapi kualitasnya setara game berbayar. Sangat ramah untuk pemain baru.",
      "Seru banget buat dimainkan bareng teman-teman. Update event-nya juga melimpah.",
      "Meskipun gratis, mekanik gameplay-nya sangat adil dan kompetitif."
    ]
  };

  const defaultTemplates = [
    "Game yang sangat solid dengan mekanik gameplay yang rapi. Sangat layak dibeli.",
    "Menawarkan pengalaman bermain yang unik dan tidak membosankan. Developer bekerja dengan baik.",
    "Salah satu game terbaik di kelasnya. Visual, audio, dan gameplay menyatu dengan sempurna."
  ];

  const reviews = [];
  const gameGenre = game.genres[0] || "Action";
  const templates = reviewTemplates[gameGenre] || defaultTemplates;

  // Choose 5 random reviewer names and templates
  const shuffledNames = [...reviewerNames].sort(() => 0.5 - Math.random());
  
  for (let i = 0; i < 5; i++) {
    const hours = Math.floor(Math.random() * 450) + 10;
    const isRecommended = Math.random() > 0.15; // 85% recommended rate
    const dateOffset = Math.floor(Math.random() * 30) + 1;
    const date = new Date();
    date.setDate(date.getDate() - dateOffset);
    const formattedDate = date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    
    let text = templates[i % templates.length] || defaultTemplates[i % defaultTemplates.length];
    if (i === 0) text = `[${game.name}] ${text}`;
    
    // Generate star rating from 1.0 to 5.0 based on recommendation
    let starRating;
    if (isRecommended) {
      starRating = (4.0 + Math.random() * 1.0).toFixed(1);
    } else {
      starRating = (1.0 + Math.random() * 2.5).toFixed(1);
    }
    
    reviews.push({
      author: shuffledNames[i % shuffledNames.length],
      hours: hours.toFixed(0) + " jam",
      rating: starRating,
      date: formattedDate,
      content: text
    });
  }
  
  return reviews;
}

// // Get detailed game descriptions
function getExtendedDescription(game) {
  const extensions = {
    "borderlands-2": "Jelajahi dunia Pandora yang liar dalam petualangan looter-shooter legendaris ini. Dilengkapi dengan jutaan variasi senjata, Borderlands 2 menggabungkan aksi tembak-menembak intens dengan elemen RPG yang mendalam. Kalahkan Handsome Jack dan bebaskan Pandora bersama rekan-rekanmu dalam mode kooperatif yang mendukung hingga empat pemain. Anda juga dapat mengembangkan keterampilan karakter Anda secara unik melalui skill tree yang bercabang, serta berburu loot langka di berbagai area yang eksotis dan berbahaya. Setiap karakter memiliki kemampuan khusus yang dapat mengubah alur pertempuran secara drastis, menjadikannya salah satu game aksi kooperatif paling adiktif sepanjang masa.",
    "counter-strike": "Sebagai pionir game penembak taktis berbasis tim, Counter-Strike menyajikan pertempuran realistis antara tim teroris dan konter-teroris. Selesaikan misi penjinakan bom atau penyelamatan sandera dalam peta-peta ikonik seperti Dust II dan Assault yang telah mendefinisikan genre FPS selama lebih dari dua dekade. Koordinasikan strategi tim Anda secara presisi untuk memenangkan setiap putaran. Latihan refleks, penempatan crosshair, dan manajemen ekonomi tim adalah kunci utama untuk mendominasi pertempuran legendaris ini. Game ini adalah fondasi dari eSports penembak taktis modern yang tetap seru dimainkan hingga sekarang.",
    "csgo": "Counter-Strike: Global Offensive memperluas gameplay taktis legendaris yang dirintis sejak tahun 1999. Game ini memperkenalkan peta, karakter, senjata, dan mode permainan baru yang lebih kompetitif. Uji keahlian menembak Anda di server resmi global dan naiki peringkat tertinggi dari Silver hingga Global Elite. Dengan pembaruan konten secara berkala dan komunitas eSports yang masif, CS:GO menawarkan tantangan kompetitif tanpa akhir. Kerja sama tim, taktik granat asap, dan kontrol recoil senjata yang presisi akan membedakan Anda dari penembak amatir lainnya. Nikmati persaingan tingkat tinggi dalam game shooter nomor satu di platform Steam.",
    "counter-strike-source": "Membawa mekanik Counter-Strike klasik ke tingkat berikutnya dengan kekuatan engine Source. Counter-Strike: Source menawarkan grafis yang diperbarui secara signifikan, sistem fisika yang lebih realistis, dan audio spasial yang memukau tanpa menghilangkan inti gameplay kompetitif yang dicintai para pemain setianya. Jelajahi peta klasik dengan detail tekstur yang lebih tajam dan interaksi lingkungan yang lebih hidup. Rasakan sensasi menembak yang lebih mulus dengan hit registration yang presisi. Ini adalah versi penyempurnaan yang sempurna bagi komunitas FPS taktis yang menginginkan visual modern pada gameplay klasik.",
    "dota-2": "Masuki arena pertempuran multiplayer paling populer di dunia. Dota 2 adalah game strategi pertempuran aksi 5v5 yang menuntut kerja sama tim yang erat, strategi cerdas, dan koordinasi cepat. Pilih dari lebih dari 120 pahlawan unik dengan kemampuan magis luar biasa untuk menghancurkan Ancient musuh. Dengan meta permainan yang terus berkembang di setiap pembaruan, setiap pertempuran menawarkan tantangan taktis baru. Kembangkan keahlian makro seperti map awareness dan mikro seperti last-hitting untuk memenangkan turnamen bergengsi ini. Dota 2 menawarkan kedalaman taktis yang hampir tak terbatas bagi para pemainnya.",
    "garrys-mod": "Kotak pasir fisik legendaris di mana batasannya hanyalah imajinasi Anda sendiri. Garry's Mod menyediakan ribuan aset dari berbagai game Valve untuk dimanipulasi secara bebas tanpa ada tujuan akhir yang membatasi. Buat kendaraan kustom, rancang bangunan unik, buat animasi lucu, atau mainkan mode kreasi komunitas populer seperti Trouble in Terrorist Town dan Prop Hunt. Anda dapat bermain dengan hukum fisika menggunakan Physgun untuk menyatukan berbagai objek secara kreatif. Bergabunglah dengan server multiplayer dan nikmati petualangan tanpa batas buatan komunitas global.",
    "half-life-2": "Ikuti perjalanan epik Gordon Freeman di Bumi yang telah dijajah oleh peradaban alien misterius bernama Combine. Dengan memadukan narasi fiksi ilmiah yang menegangkan, desain level yang inovatif, dan senjata ikonik Gravity Gun, Half-Life 2 diakui secara universal sebagai salah satu game FPS terbaik sepanjang masa. Manipulasi objek di sekitar Anda untuk memecahkan teka-teki lingkungan dan mengalahkan pasukan penjajah. Rasakan atmosfer cerita yang mendalam, karakter yang hidup, dan petualangan sinematik revolusioner yang mendefinisikan standar baru industri game.",
    "heroes-generals": "Ikut serta dalam perang dunia kedua berskala besar dalam game aksi-strategi militer masif. Sebagai prajurit di lapangan, Anda akan bertempur bersama ribuan pemain lain di berbagai medan perang Eropa yang dinamis. Kelola logistik, pimpin skuadron udara, atau kemudikan tank tempur legendaris untuk meraih kemenangan bagi faksi Anda. Keputusan strategis jenderal di peta global akan memengaruhi jalannya pertempuran infanteri secara langsung. Berjuanglah demi kehormatan faksi Anda, kuasai wilayah strategis musuh, dan nikmati perang skala besar yang imersif.",
    "left-4-dead-2": "Hadapi kiamat zombie bersama tiga orang teman Anda dalam petualangan horor kooperatif yang sangat menegangkan. Left 4 Dead 2 menampilkan AI 'Director 2.0' yang menyesuaikan cuaca, jumlah zombie, dan spawn item secara dinamis berdasarkan performa tim Anda, memastikan setiap permainan terasa unik dan menantang. Persiapkan senjata api dan senjata jarak dekat seperti gergaji mesin untuk menembus gerombolan Infected yang ganas. Selamatkan diri Anda bersama tim menuju zona evakuasi sebelum monster spesial melumpuhkan pertahanan Anda.",
    "payday-2": "Rencanakan dan laksanakan aksi perampokan bank terbesar di Washington DC bersama kru Payday Anda. Mulai dari misi penyusupan senyap hingga kontak tembak terbuka yang intens dengan polisi, PAYDAY 2 menawarkan kustomisasi senjata yang luas, pohon keahlian yang mendalam, dan kerja sama tim kooperatif yang sangat memuaskan. Kumpulkan uang hasil jarahan untuk meningkatkan topeng, perlengkapan heist, dan membeli kontrak baru yang lebih berisiko. Setiap kontrak menawarkan tantangan unik dengan berbagai cara penyelesaian taktis yang berbeda.",
    "portal": "Gunakan teknologi portal inovatif untuk memecahkan teka-teki ruang dan fisika di Laboratorium Aperture Science. Ditemani oleh narasi humor gelap dari AI GlaDOS yang ikonik, Portal menantang Anda untuk berpikir di luar batas logika spasial tradisional untuk melarikan diri dari eksperimen berbahaya. Tembakkan portal biru dan oranye untuk menembus tembok, memanipulasi momentum gravitasi, dan melompati rintangan. Temukan rahasia gelap di balik fasilitas penelitian yang tampak steril namun penuh dengan konspirasi misterius ini.",
    "portal-2": "Kembali ke Aperture Science untuk petualangan portal yang jauh lebih besar, menantang, dan dipenuhi cerita emosional. Portal 2 memperluas mekanik portal asli dengan penambahan gel traksi, jembatan cahaya, laser, serta menyertakan mode kooperatif terpisah dengan karakter robot Atlas dan P-Body yang membutuhkan komunikasi tim yang sempurna. Pecahkan teka-teki yang lebih kompleks bersama Wheatley dan GlaDOS dalam cerita fiksi ilmiah yang dipenuhi komedi cerdas. Ini adalah mahakarya teka-teki kooperatif yang wajib dicoba oleh semua gamer.",
    "robocraft": "Bangun kendaraan tempur robot Anda sendiri menggunakan berbagai balok pelindung, senjata laser, sayap terbang, dan pendorong roket kustom. Uji kreasi robot Anda dalam pertempuran online 10v10 yang penuh dengan kekacauan taktis. Hancurkan bagian demi bagian robot musuh secara presisi untuk melumpuhkan pergerakan atau persenjataan mereka di medan perang. Dapatkan suku cadang baru untuk terus merakit robot impian Anda. Tunjukkan kreativitas perakitan mekanis dan keahlian tempur Anda di arena pertempuran robotik global.",
    "civilization-v": "Pimpin peradaban Anda dari zaman batu prasejarah hingga zaman penjelajahan antariksa futuristik dalam game strategi berbasis giliran terpopuler. Sid Meier's Civilization V menantang Anda untuk menyeimbangkan diplomasi politik, perdagangan ekonomi, kemajuan teknologi, dan kekuatan militer untuk mendominasi dunia. Temui para pemimpin sejarah terkenal seperti Gandhi atau Napoleon, bangun keajaiban dunia untuk memperkuat kekaisaran Anda, dan kelola wilayah kekuasaan Anda secara taktis di peta heksagonal yang dinamis.",
    "team-fortress-2": "Pilih satu dari sembilan kelas karakter unik—mulai dari Spy yang licik, Medic yang berdedikasi, hingga Heavy yang perkasa—dalam game tembak-menembak berbasis tim yang penuh warna dan humor kartun yang khas. Team Fortress 2 terus dicintai karena gameplay kelasnya yang sangat seimbang, mode permainan yang bervariasi seperti Payload dan Control Point, serta koleksi kosmetik topi yang legendaris. Kuasai peta tempur bersama tim Anda dan nikmati game aksi santai namun kompetitif yang ramah bagi semua kalangan.",
    "terraria": "Gali, bertarung, jelajah, dan bangun di dunia 2D yang luas dan penuh dengan keajaiban serta bahaya mistis. Terraria memadukan elemen eksplorasi sandbox dengan aksi petualangan RPG yang menantang. Kalahkan bos monster raksasa, kumpulkan material langka, bangun rumah untuk NPC, dan rancang kota impian Anda sendiri. Temukan ratusan jenis senjata unik, perlengkapan sihir, dan kerajinan tangan di berbagai bioma bawah tanah yang misterius. Petualangan tanpa batas menanti di dunia piksel yang indah ini.",
    "skyrim": "Jelajahi provinsi utara Skyrim yang dingin dalam petualangan RPG dunia terbuka legendaris yang menetapkan standar baru untuk genre fantasi. Sebagai Dragonborn, Anda memiliki kekuatan suara kuno untuk bertarung melawan naga raksasa yang bangkit kembali untuk menghancurkan dunia. Nikmati kebebasan penuh untuk menentukan jalan hidup karakter Anda sendiri—menjadi ksatria perkasa, penyihir agung, atau pembunuh bayaran yang senyap. Buat takdir Anda sendiri di dunia fantasi yang sangat luas, dinamis, dan dipenuhi misteri.",
    "unturned": "Bertahan hidup di dunia pasca-kiamat yang dipenuhi zombie dalam game sandbox survival bergaya voxel yang adiktif. Kumpulkan bahan makanan, cari persediaan medis, bangun markas pertahanan yang kokoh, dan buat peralatan kustom untuk bertahan hidup dari ancaman zombie serta pemain lain. Bekerja samalah dengan teman-teman Anda untuk membentuk aliansi yang kuat atau hadapi mereka dalam mode PvP yang menegangkan. Kemudikan kendaraan darat, laut, maupun udara untuk menjelajahi peta dunia yang luas.",
    "war-thunder": "Kemudikan kendaraan tempur militer paling ikonik dari angkatan darat, laut, dan udara dalam simulasi perang militer lintas platform terlengkap. War Thunder menyajikan pertempuran taktis yang realistis dengan sistem kerusakan mekanis yang sangat detail untuk ratusan tank, pesawat tempur, dan kapal perang historis. Rasakan sensasi pertempuran gabungan berskala besar di berbagai medan perang bersejarah dengan efek cuaca dinamis dan visual memukau. Kustomisasikan armada perang Anda demi dominasi di garis depan pertempuran.",
    "warframe": "Kendalikan robot tempur Tenno yang lincah dan mematikan dalam petualangan aksi fiksi ilmiah luar angkasa yang cepat dan menegangkan. Warframe menawarkan pertempuran kooperatif bersudut pandang orang ketiga dengan sistem pergerakan parkour yang dinamis, ratusan jenis senjata futuristik untuk dikoleksi, dan misi eksplorasi tata surya yang terus diperbarui. Hadapi faksi-faksi musuh yang kejam dan tingkatkan kemampuan Warframe Anda dengan modifikasi kartu taktis yang mendalam. Bergabunglah dengan komunitas ninja luar angkasa."
  };
  return extensions[game.id] || game.description;
}

// Get how many times a game name appears in rules (as antecedent + consequent)
function getRulesAppearanceCount(gameName) {
  if (!appState.rules || appState.rules.length === 0) return 0;
  let count = 0;
  appState.rules.forEach(rule => {
    (rule.antecedents || []).forEach(n => {
      if (n.toLowerCase() === gameName.toLowerCase()) count++;
    });
    (rule.consequents || []).forEach(n => {
      if (n.toLowerCase() === gameName.toLowerCase()) count++;
    });
  });
  return count;
}

// Convert rules frequency count to a realistic download number string
function computeDownloadsFromRulesCount(count) {
  // Scale: count 0 → 5M baseline, each appearance adds ~15M downloads
  const base = 5000000;
  const perCount = 15000000;
  const total = Math.round(base + count * perCount);
  return total.toLocaleString('id-ID') + '+';
}

// Calculate game popularity based on frequency in rules (sorted by download count = rules frequency)
function getGlobalPopularityList() {
  return [...gamesData].sort((a, b) => {
    const countA = getRulesAppearanceCount(a.name);
    const countB = getRulesAppearanceCount(b.name);
    return countB - countA;
  });
}

// Helper: format large numbers to compact Indonesian e.g. "12 Jt+", "148 Rb", "154 Jt+"
function formatCompactIndonesian(numStr, isInteger = false) {
  if (!numStr) return "-";
  const hasPlus = numStr.includes('+');
  const cleanStr = numStr.replace(/[^\d]/g, '');
  const num = parseInt(cleanStr, 10);
  if (isNaN(num)) return numStr;
  
  const plusSuffix = hasPlus ? '+' : '';
  
  if (num >= 1e9) {
    if (isInteger) {
      return Math.floor(num / 1e9) + ' M' + plusSuffix;
    }
    return (num / 1e9).toFixed(1).replace('.', ',').replace(',0', '') + ' M' + plusSuffix;
  } else if (num >= 1e6) {
    if (isInteger) {
      return Math.floor(num / 1e6) + ' Jt' + plusSuffix;
    }
    return (num / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + ' Jt' + plusSuffix;
  } else if (num >= 1e3) {
    return (num / 1e3).toFixed(0) + ' Rb' + plusSuffix;
  }
  return num + plusSuffix;
}

// Helper: Get additional realistic metadata for games
function getGameMetadataInfo(game) {
  const downloadSizes = {
    "borderlands-2": "13 GB", "counter-strike": "500 MB", "csgo": "15 GB",
    "counter-strike-source": "5 GB", "dota-2": "15 GB", "garrys-mod": "5 GB",
    "half-life-2": "6.5 GB", "heroes-generals": "3 GB", "left-4-dead-2": "13 GB",
    "payday-2": "83 GB", "portal": "5 GB", "portal-2": "8 GB",
    "robocraft": "2 GB", "civilization-v": "8 GB", "team-fortress-2": "15 GB",
    "terraria": "200 MB", "skyrim": "6 GB", "unturned": "4 GB",
    "war-thunder": "17 GB", "warframe": "35 GB"
  };

  const reviewCounts = {
    "borderlands-2": "254.120", "counter-strike": "148.900", "csgo": "7.842.150",
    "counter-strike-source": "94.500", "dota-2": "2.145.890", "garrys-mod": "912.400",
    "half-life-2": "168.300", "heroes-generals": "38.500", "left-4-dead-2": "652.800",
    "payday-2": "412.300", "portal": "115.000", "portal-2": "318.400",
    "robocraft": "124.000", "civilization-v": "165.700", "team-fortress-2": "982.500",
    "terraria": "1.204.560", "skyrim": "458.200", "unturned": "512.600",
    "war-thunder": "385.900", "warframe": "582.400"
  };

  // Compute download count dynamically from rules frequency
  const rulesCount = getRulesAppearanceCount(game.name);
  const dynamicDownloads = computeDownloadsFromRulesCount(rulesCount);

  // Age rating mapping (Rating Usia)
  const ageRatings = {
    "borderlands-2": "18+", "counter-strike": "18+", "csgo": "18+",
    "counter-strike-source": "18+", "dota-2": "12+", "garrys-mod": "12+",
    "half-life-2": "18+", "heroes-generals": "18+", "left-4-dead-2": "18+",
    "payday-2": "18+", "portal": "3+", "portal-2": "3+",
    "robocraft": "12+", "civilization-v": "12+", "team-fortress-2": "12+",
    "terraria": "12+", "skyrim": "18+", "unturned": "12+",
    "war-thunder": "12+", "warframe": "18+"
  };
  const ageLabel = ageRatings[game.id] || "12+";

  return {
    downloadSize: downloadSizes[game.id] || "10 GB",
    downloadsCount: formatCompactIndonesian(dynamicDownloads, true),
    reviewsCount: formatCompactIndonesian(reviewCounts[game.id] || "50.000", false),
    ratingLabel: ageLabel
  };
}

// Get realistic system requirements specs for each game
function getSystemRequirements(game) {
  const specs = {
    "borderlands-2": {
      min: { os: "Windows XP SP3", cpu: "2.4 GHz Dual Core Processor", ram: "2 GB", gpu: "NVIDIA GeForce 8500 / ATI Radeon HD 2600", dx: "Version 9.0c", hdd: "13 GB" },
      rec: { os: "Windows XP SP3 / Vista / 7", cpu: "2.3 GHz Quad Core Processor", ram: "2 GB", gpu: "NVIDIA GeForce GTX 560 / ATI Radeon HD 5850", dx: "Version 9.0c", hdd: "20 GB" }
    },
    "counter-strike": {
      min: { os: "Windows XP / Vista / 7", cpu: "500 MHz Processor", ram: "96 MB", gpu: "16 MB Video Card", dx: "Version 9.0", hdd: "500 MB" },
      rec: { os: "Windows 7 (32/64-bit)", cpu: "800 MHz Processor", ram: "128 MB", gpu: "32 MB+ Video Card", dx: "Version 9.0", hdd: "1 GB" }
    },
    "csgo": {
      min: { os: "Windows 7 / Vista / XP", cpu: "Intel Core 2 Duo E6600 / AMD Phenom X3 8750", ram: "2 GB", gpu: "Video card must be 256 MB or more", dx: "Version 9.0c", hdd: "15 GB" },
      rec: { os: "Windows 10/11 (64-bit)", cpu: "Intel Core i3 / AMD FX-series", ram: "4 GB", gpu: "NVIDIA GeForce GTX 660 / AMD Radeon HD 7850", dx: "Version 11", hdd: "20 GB" }
    },
    "counter-strike-source": {
      min: { os: "Windows 7 / Vista / XP", cpu: "1.7 GHz Processor", ram: "512 MB", gpu: "DirectX 8.1 level Graphics Card", dx: "Version 8.1", hdd: "5 GB" },
      rec: { os: "Windows 7 / 8 / 10", cpu: "Pentium 4 processor (3.0GHz or better)", ram: "1 GB", gpu: "DirectX 9 level Graphics Card", dx: "Version 9.0c", hdd: "7 GB" }
    },
    "dota-2": {
      min: { os: "Windows 7 / 8 / 10 (64-bit)", cpu: "Dual core from Intel or AMD at 2.8 GHz", ram: "4 GB", gpu: "NVIDIA GeForce 8600/9600GT / ATI/AMD Radeon HD2600/3600", dx: "Version 11", hdd: "15 GB" },
      rec: { os: "Windows 10/11 (64-bit)", cpu: "Intel Core i5 / AMD Ryzen 5", ram: "8 GB", gpu: "NVIDIA GeForce GTX 960 / AMD Radeon R9 280", dx: "Version 11", hdd: "20 GB SSD" }
    },
    "garrys-mod": {
      min: { os: "Windows 7 / 8 / 8.1 / 10", cpu: "2.5 GHz Processor or better", ram: "4 GB", gpu: "1 GB Dedicated VRAM", dx: "Version 9.0c", hdd: "5 GB" },
      rec: { os: "Windows 10/11 (64-bit)", cpu: "3.0 GHz Multi-Core Processor", ram: "8 GB", gpu: "4 GB Dedicated VRAM", dx: "Version 10", hdd: "10 GB" }
    },
    "half-life-2": {
      min: { os: "Windows 7 / Vista / XP", cpu: "1.7 GHz Processor", ram: "512 MB", gpu: "DirectX 8.1 level Graphics Card", dx: "Version 8.1", hdd: "6.5 GB" },
      rec: { os: "Windows 7 / 8 / 10", cpu: "Pentium 4 processor (3.0GHz or better)", ram: "1 GB", gpu: "DirectX 9 level Graphics Card", dx: "Version 9.0c", hdd: "10 GB" }
    },
    "heroes-generals": {
      min: { os: "Windows 7 (64-bit)", cpu: "2GHz CPU w. dual-core", ram: "4 GB", gpu: "NVIDIA GeForce 560 / AMD HD 6870", dx: "Version 11", hdd: "3 GB" },
      rec: { os: "Windows 10 (64-bit)", cpu: "Intel i5 / AMD Ryzen 5", ram: "8 GB", gpu: "NVIDIA GTX 970 / AMD Radeon R9 290", dx: "Version 11", hdd: "5 GB" }
    },
    "left-4-dead-2": {
      min: { os: "Windows 7 / Vista / XP", cpu: "Pentium 4 3.0GHz", ram: "2 GB", gpu: "Shader 3.0 support Video Card", dx: "Version 9.0c", hdd: "13 GB" },
      rec: { os: "Windows 7 / 8 / 10", cpu: "Intel Core 2 Duo 2.4GHz", ram: "2 GB", gpu: "NVIDIA GeForce 7600 / ATI X1600", dx: "Version 9.0c", hdd: "15 GB" }
    },
    "payday-2": {
      min: { os: "Windows 7", cpu: "2 GHz Intel Dual Core Processor", ram: "4 GB", gpu: "NVIDIA GeForce 8800/ATI Radeon HD 2600", dx: "Version 9.0c", hdd: "83 GB" },
      rec: { os: "Windows 10 (64-bit)", cpu: "2.3 GHz Intel Quad Core Processor", ram: "8 GB", gpu: "NVIDIA GeForce GTX 460/ATI Radeon HD 5850", dx: "Version 11", hdd: "83 GB" }
    },
    "portal": {
      min: { os: "Windows 7 / Vista / XP", cpu: "1.7 GHz Processor", ram: "512 MB", gpu: "DirectX 8.1 level Graphics Card", dx: "Version 8.1", hdd: "5 GB" },
      rec: { os: "Windows 7 / 8 / 10", cpu: "Pentium 4 processor (3.0GHz or better)", ram: "1 GB", gpu: "DirectX 9 level Graphics Card", dx: "Version 9.0c", hdd: "5 GB" }
    },
    "portal-2": {
      min: { os: "Windows 7 / Vista / XP", cpu: "3.0 GHz P4, Dual Core 2.0 or AMD64X2", ram: "2 GB", gpu: "Video card must be 128 MB or more", dx: "Version 9.0c", hdd: "8 GB" },
      rec: { os: "Windows 10/11 (64-bit)", cpu: "Intel Core i3 / AMD Phenom II", ram: "4 GB", gpu: "NVIDIA GeForce GTX 460 / AMD Radeon HD 5850", dx: "Version 9.0c", hdd: "10 GB" }
    },
    "robocraft": {
      min: { os: "Windows 7", cpu: "Intel Dual Core", ram: "4 GB", gpu: "NVIDIA GeForce 8800 / Radeon HD 3850", dx: "Version 9.0c", hdd: "2 GB" },
      rec: { os: "Windows 10", cpu: "Intel Core i3", ram: "8 GB", gpu: "NVIDIA GeForce GTX 550 / Radeon HD 5770", dx: "Version 11", hdd: "3 GB" }
    },
    "civilization-v": {
      min: { os: "Windows 7", cpu: "Intel Core 2 Duo 1.8 GHz / AMD Athlon X2 64 2.0 GHz", ram: "2 GB", gpu: "256 MB ATI HD2600 XT / NVIDIA 7900 GS", dx: "Version 9.0c", hdd: "8 GB" },
      rec: { os: "Windows 7 / 8 / 10", cpu: "1.8 GHz Quad Core CPU", ram: "4 GB", gpu: "512 MB ATI Radeon HD 4800 / NVIDIA GeForce 9800", dx: "Version 11", hdd: "8 GB" }
    },
    "team-fortress-2": {
      min: { os: "Windows 7 (32/64-bit) / Vista / XP", cpu: "1.7 GHz Processor or better", ram: "512 MB", gpu: "NVIDIA GeForce 6 / ATI Radeon 9600", dx: "Version 8.1", hdd: "15 GB" },
      rec: { os: "Windows 7 / 8 / 10", cpu: "Pentium 4 processor (3.0GHz or better)", ram: "1 GB", gpu: "NVIDIA GeForce 8 / ATI Radeon X1600", dx: "Version 9.0c", hdd: "15 GB" }
    },
    "terraria": {
      min: { os: "Windows XP / Vista / 7 / 8 / 8.1 / 10", cpu: "1.6 GHz Processor", ram: "2 GB", gpu: "128MB Video Memory, Shader Model 1.1", dx: "Version 9.0c", hdd: "200 MB" },
      rec: { os: "Windows 7 / 8 / 10", cpu: "Dual Core 3.0 GHz", ram: "4 GB", gpu: "256MB Video Memory, Shader Model 2.0", dx: "Version 9.0c", hdd: "200 MB" }
    },
    "skyrim": {
      min: { os: "Windows 7 / Vista / XP (32 or 64 bit)", cpu: "Dual Core 2.0GHz or equivalent", ram: "2 GB", gpu: "DirectX 9c compliant card with 512MB RAM", dx: "Version 9.0c", hdd: "6 GB" },
      rec: { os: "Windows 7 / 8 / 10", cpu: "Quad-core Intel or AMD CPU", ram: "4 GB", gpu: "NVIDIA GeForce GTX 260 / ATI Radeon 4890", dx: "Version 9.0c", hdd: "6 GB" }
    },
    "unturned": {
      min: { os: "Windows 7 (64-bit)", cpu: "2 GHz Processor", ram: "4 GB", gpu: "DirectX 9 compatible graphics card", dx: "Version 9.0c", hdd: "4 GB" },
      rec: { os: "Windows 10 (64-bit)", cpu: "3 GHz Processor", ram: "8 GB", gpu: "NVIDIA GTX 750 / AMD HD 7850", dx: "Version 11", hdd: "4 GB" }
    },
    "war-thunder": {
      min: { os: "Windows 7 / 8 / 10 (64-bit)", cpu: "Dual-Core 2.2 GHz", ram: "4 GB", gpu: "Intel HD Graphics 5100 / NVIDIA GeForce GT 520", dx: "Version 10", hdd: "17 GB" },
      rec: { os: "Windows 10/11 (64-bit)", cpu: "Intel Core i5 / AMD Ryzen 5", ram: "8 GB", gpu: "NVIDIA GeForce GTX 960 / AMD Radeon R9 280", dx: "Version 11", hdd: "35 GB" }
    },
    "warframe": {
      min: { os: "Windows 7 (64-bit)", cpu: "Intel Core 2 Duo e6400 / AMD Athlon x64 4000+", ram: "4 GB", gpu: "DirectX 10 compatible Video Card", dx: "Version 10", hdd: "35 GB" },
      rec: { os: "Windows 10 (64-bit)", cpu: "Intel Core i5-4430 / AMD FX-8370", ram: "8 GB", gpu: "NVIDIA GeForce GTX 1050 / AMD Radeon RX 560", dx: "Version 11", hdd: "40 GB" }
    }
  };
  return specs[game.id] || {
    min: { os: "Windows 10", cpu: "Dual Core", ram: "4 GB", gpu: "1 GB VRAM", dx: "Version 11", hdd: "10 GB" },
    rec: { os: "Windows 10/11", cpu: "Quad Core", ram: "8 GB", gpu: "2 GB VRAM", dx: "Version 11", hdd: "15 GB" }
  };
}

// Navigasi Halaman SPA
function showStorePage() {
  document.getElementById('detail-page').classList.remove('active');
  document.getElementById('store-page').classList.add('active');
  appState.activePage = 'store';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showDetailPage() {
  document.getElementById('store-page').classList.remove('active');
  document.getElementById('detail-page').classList.add('active');
  appState.activePage = 'detail';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Update Action Button inside Detail Page
function updateModalActionBtn(gameId) {
  const placeholder = document.getElementById('detail-action-btn-placeholder');
  if (!placeholder) return;
  
  const game = findGameById(gameId);
  if (!game) return;
  
  const isInCart = appState.cart.some(item => item.id === gameId);
  if (isInCart) {
    placeholder.innerHTML = `<button class="btn-primary" style="background: var(--bg-hover); border: 1px solid var(--color-green); width: 100%;" onclick="toggleCart('${gameId}')"><i class="fa-solid fa-check"></i> Di Keranjang</button>`;
  } else {
    placeholder.innerHTML = `<button class="btn-primary" style="width: 100%;" onclick="toggleCart('${gameId}')"><i class="fa-solid fa-cart-plus"></i> Tambah ke Keranjang</button>`;
  }
}

// Open Game Detail Page & Calculate Apriori Recommendations
function openGameDetailModal(gameId) {
  const game = findGameById(gameId);
  if (!game) return;
  
  const detailImg = document.getElementById('detail-game-img');
  detailImg.style.display = 'block';
  const existingFallback = detailImg.parentElement.querySelector('.game-img-fallback');
  if (existingFallback) {
    existingFallback.remove();
  }
  
  detailImg.src = game.image;
  detailImg.alt = game.name;
  detailImg.onerror = () => handleImageError(detailImg, game.name);
  
  document.getElementById('detail-game-title').textContent = game.name;
  
  // Set developer subtitle below game title
  document.getElementById('detail-game-developer-sub').textContent = game.developer;

  const gameRatingStars = (parseInt(game.rating) / 20).toFixed(1);
  
  // Bind new metadata card info
  const metaInfo = getGameMetadataInfo(game);
  document.getElementById('meta-star-rating').textContent = gameRatingStars;
  document.getElementById('meta-rating-label').textContent = metaInfo.ratingLabel;
  document.getElementById('meta-reviews-count').textContent = `${metaInfo.reviewsCount} ulasan`;
  document.getElementById('meta-download-size').textContent = metaInfo.downloadSize;
  document.getElementById('meta-downloads-count').textContent = metaInfo.downloadsCount;
  document.getElementById('meta-released-year').textContent = game.released;

  document.getElementById('detail-game-price').textContent = formatPrice(game.price);
  document.getElementById('detail-game-desc').textContent = getExtendedDescription(game);
  
  // Render Genres
  const genreContainer = document.getElementById('detail-game-genres');
  genreContainer.innerHTML = game.genres.map(g => `<span class="game-card-genre">${g}</span>`).join('');
  
  // Render Buy Action Button
  updateModalActionBtn(gameId);
  
  // Render System Requirements Specs
  const sysReqs = getSystemRequirements(game);
  document.getElementById('spec-min-os').textContent = sysReqs.min.os;
  document.getElementById('spec-min-cpu').textContent = sysReqs.min.cpu;
  document.getElementById('spec-min-ram').textContent = sysReqs.min.ram;
  document.getElementById('spec-min-gpu').textContent = sysReqs.min.gpu;
  document.getElementById('spec-min-dx').textContent = sysReqs.min.dx;
  document.getElementById('spec-min-hdd').textContent = sysReqs.min.hdd;
  
  document.getElementById('spec-rec-os').textContent = sysReqs.rec.os;
  document.getElementById('spec-rec-cpu').textContent = sysReqs.rec.cpu;
  document.getElementById('spec-rec-ram').textContent = sysReqs.rec.ram;
  document.getElementById('spec-rec-gpu').textContent = sysReqs.rec.gpu;
  document.getElementById('spec-rec-dx').textContent = sysReqs.rec.dx;
  document.getElementById('spec-rec-hdd').textContent = sysReqs.rec.hdd;

  // Calculate Apriori Recommendations (single antecedent based on current game)
  const rawRecs = getAprioriRecommendations([game.name]);
  
  // Apriori recommendations (exclude current game)
  const aprioriRecs = rawRecs.filter(r => r.game.id !== game.id);
  
  // Render Apriori Recommendations
  const recsGrid = document.getElementById('detail-recs-grid');
  recsGrid.innerHTML = '';
  
  const aprioriSection = document.getElementById('detail-apriori-section');
  
  if (aprioriRecs.length === 0) {
    // Hide entire section if no Apriori results
    aprioriSection.style.display = 'none';
  } else {
    aprioriSection.style.display = 'block';
    aprioriRecs.forEach(rec => {
      const recGame = rec.game;
      const card = document.createElement('div');
      card.className = 'rec-card';
      card.onclick = () => {
        openGameDetailModal(recGame.id);
      };
      
      const recStars = (parseInt(recGame.rating) / 20).toFixed(1);
      const badge = `<span class="metric-badge" style="background: rgba(255, 153, 0, 0.15); border-color: var(--color-accent); color: var(--color-accent); display: flex; align-items: center; gap: 3px;"><i class="fa-solid fa-star"></i> ${recStars}</span>`;
        
      card.innerHTML = `
        <div style="position:relative; width:100%; padding-top:47%; background:#121921;">
          <img src="${recGame.image}" alt="${recGame.name}" class="rec-card-img" style="position:absolute; top:0; left:0; width:100%; height:100%; object-fit:cover;" onerror="handleImageError(this, this.alt)">
        </div>
        <div class="rec-card-info">
          <span class="rec-card-title">${recGame.name}</span>
          <div class="rec-card-footer">
            <span class="rec-card-price">${formatPrice(recGame.price)}</span>
            ${badge}
          </div>
        </div>
      `;
      recsGrid.appendChild(card);
    });
  }

  // Render Popular Games (exactly 5 games, excluding current game and apriori recommendations)
  const popularGrid = document.getElementById('detail-popular-grid');
  popularGrid.innerHTML = '';
  
  document.getElementById('detail-popular-section').style.display = 'block';
  
  const popList = getGlobalPopularityList();
  const filteredPop = popList.filter(g => g.id !== game.id && !aprioriRecs.some(ar => ar.game.id === g.id));
  
  const displayPop = filteredPop.slice(0, 5);
  displayPop.forEach(popGame => {
    const card = document.createElement('div');
    card.className = 'rec-card';
    card.onclick = () => {
      openGameDetailModal(popGame.id);
    };
    
    const recStars = (parseInt(popGame.rating) / 20).toFixed(1);
    const badge = `<span class="metric-badge" style="background: rgba(255, 153, 0, 0.15); border-color: var(--color-accent); color: var(--color-accent); display: flex; align-items: center; gap: 3px;"><i class="fa-solid fa-star"></i> ${recStars}</span>`;
      
    card.innerHTML = `
      <div style="position:relative; width:100%; padding-top:47%; background:#121921;">
        <img src="${popGame.image}" alt="${popGame.name}" class="rec-card-img" style="position:absolute; top:0; left:0; width:100%; height:100%; object-fit:cover;" onerror="handleImageError(this, this.alt)">
      </div>
      <div class="rec-card-info">
        <span class="rec-card-title">${popGame.name}</span>
        <div class="rec-card-footer">
          <span class="rec-card-price">${formatPrice(popGame.price)}</span>
          ${badge}
        </div>
      </div>
    `;
    popularGrid.appendChild(card);
  });

  // Generate and Render User Reviews
  const reviews = generateReviewsForGame(game);
  const reviewsList = document.getElementById('detail-reviews-list');
  reviewsList.innerHTML = '';
  reviews.forEach(rev => {
    const starNum = parseFloat(rev.rating);
    const ratingClass = starNum >= 4.0 ? 'recommend-yes' : 'recommend-no';
    
    // Generate stars visual
    let starsHtml = '';
    const roundedStars = Math.round(starNum);
    for (let s = 1; s <= 5; s++) {
      if (s <= roundedStars) {
        starsHtml += '<i class="fa-solid fa-star" style="color: var(--color-accent); margin-right: 2px;"></i>';
      } else {
        starsHtml += '<i class="fa-regular fa-star" style="color: var(--color-text-muted); margin-right: 2px;"></i>';
      }
    }
    
    const card = document.createElement('div');
    card.className = 'user-review-card';
    card.innerHTML = `
      <div class="review-author-col">
        <span class="review-author-name"><i class="fa-solid fa-user"></i> ${rev.author}</span>
        <span class="review-author-hours"><i class="fa-solid fa-clock"></i> ${rev.hours}</span>
      </div>
      <div class="review-content-col">
        <div class="review-header-row">
          <span class="review-recommendation ${ratingClass}" style="display: flex; align-items: center; gap: 5px;">
            ${starsHtml} <strong style="margin-left: 5px; color: #fff;">${rev.rating}</strong>
          </span>
          <span class="review-date">Diposting: ${rev.date}</span>
        </div>
        <p class="review-text">${rev.content}</p>
      </div>
    `;
    reviewsList.appendChild(card);
  });
  
  showDetailPage();
}

// -------------------------------------------------------------
// EVENT LISTENERS & SETUP
// -------------------------------------------------------------
function initApp() {
  // Search Box Event (now located in the header)
  document.getElementById('search-input').addEventListener('input', (e) => {
    appState.searchQuery = e.target.value;
    renderStoreCatalog();
  });
  
  const cartDrawer = document.getElementById('cart-drawer');
  const cartOverlay = document.getElementById('cart-drawer-overlay');
  
  const openCart = () => {
    cartDrawer.classList.add('active');
    cartOverlay.classList.add('active');
  };
  
  const closeCart = () => {
    cartDrawer.classList.remove('active');
    cartOverlay.classList.remove('active');
  };
  
  document.getElementById('cart-toggle-btn').addEventListener('click', openCart);
  document.getElementById('cart-close-btn').addEventListener('click', closeCart);
  cartOverlay.addEventListener('click', closeCart);
  
  document.getElementById('cart-checkout-btn').addEventListener('click', () => {
    if (appState.cart.length === 0) return;
    
    alert(`Terima kasih telah berbelanja! Pembelian ${appState.cart.length} game berhasil disimulasikan.`);
    appState.cart = [];
    renderCart();
    renderStoreCatalog();
    renderPopularCarousel();
    closeCart();
  });
  
  document.getElementById('back-to-store-btn').addEventListener('click', showStorePage);
  document.getElementById('logo-btn').addEventListener('click', (e) => {
    e.preventDefault();
    // Reset filters
    document.getElementById('search-input').value = '';
    appState.searchQuery = '';
    appState.selectedGenre = 'all';
    document.querySelectorAll('.genre-badge').forEach(b => b.classList.remove('active'));
    const allBadge = document.querySelector('.genre-badge[data-genre="all"]');
    if (allBadge) allBadge.classList.add('active');
    
    renderStoreCatalog();
    showStorePage();
  });

  // Load Apriori Rules Base from rekomendasi_game.json
  fetch('rekomendasi_game.json')
    .then(response => {
      if (!response.ok) {
        throw new Error('rekomendasi_game.json file not found or inaccessible.');
      }
      return response.json();
    })
    .then(data => {
      if (Array.isArray(data)) {
        // Parse and normalize the Google Colab rules format
        appState.rules = processLoadedRules(data);
        console.log('Successfully loaded and normalized rules from rekomendasi_game.json:', appState.rules.length);
      } else {
        throw new Error('JSON format is not an array.');
      }
    })
    .catch(error => {
      console.warn('Failed to load rekomendasi_game.json (using fallback mock rules instead):', error.message);
      appState.rules = processLoadedRules(fallbackRules);
    })
    .finally(() => {
      renderGenreFilters();
      initPopularCarousel();
      renderStoreCatalog();
      renderCart();
    });
}

document.addEventListener('DOMContentLoaded', initApp);

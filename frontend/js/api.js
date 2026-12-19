const DATABASE_KEY = "deu-kayip-buluntu:mock-db:v1";
const SESSION_KEY = "deu-kayip-buluntu:mock-session:v1";
const MATCHING_VERSION = 5;
const MATCH_THRESHOLD = 60;

const demoAccounts = {
  student: {
    id: "student-demo",
    email: "deniz.yilmaz@ogr.deu.edu.tr",
    password: "DEUdemo2026!",
    name: "Deniz Yılmaz",
    role: "student",
  },
  staff: {
    id: "staff-demo",
    username: "guvenlik",
    password: "DEUdemo2026!",
    name: "DEÜ Güvenlik Birimi",
    role: "staff",
  },
};

const hoursAgo = (hours) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
const daysAgo = (days, hours = 10) => new Date(Date.now() - days * 24 * 60 * 60 * 1000 - hours * 60 * 60 * 1000).toISOString();

function createSeedData() {
  const foundItems = [
    {
      id: 1001,
      title: "Siyah deri cüzdan",
      category: "Cüzdan",
      color: "Siyah",
      material: "Deri",
      features: "Fermuarlı, içinde mavi bir kartlık var.",
      faculty: "İİBF",
      location: "İİBF, zemin kat",
      foundAt: hoursAgo(3),
      description: "Danışma masasına teslim edildi.",
      status: "ACTIVE",
      icon: "wallet",
      image: "",
      submittedBy: "DEÜ Güvenlik Birimi",
    },
    {
      id: 1002,
      title: "Kablosuz kulaklık kutusu",
      category: "Elektronik",
      color: "Beyaz",
      material: "Plastik",
      features: "Kompakt, üzerinde küçük bir çizik bulunuyor.",
      faculty: "Mühendislik Fakültesi",
      location: "Mühendislik, B blok",
      foundAt: hoursAgo(8),
      description: "Güvenlik noktasında muhafaza ediliyor.",
      status: "ACTIVE",
      icon: "headphones",
      image: "",
      submittedBy: "DEÜ Güvenlik Birimi",
    },
    {
      id: 1003,
      title: "Öğrenci kartı",
      category: "Öğrenci Kartı",
      color: "Lacivert",
      material: "Plastik",
      features: "Lacivert kılıf içinde tek kart.",
      faculty: "Merkez Kampüs",
      location: "Merkez Kütüphane girişi",
      foundAt: daysAgo(1, 2),
      description: "Kütüphane danışmasından teslim alınabilir.",
      status: "ACTIVE",
      icon: "card",
      image: "",
      submittedBy: "DEÜ Güvenlik Birimi",
    },
    {
      id: 1004,
      title: "Gri sırt çantası",
      category: "Çanta",
      color: "Gri",
      material: "Kumaş",
      features: "Ön gözünde küçük bir anahtarlık var.",
      faculty: "Edebiyat Fakültesi",
      location: "Edebiyat Fakültesi, kantin",
      foundAt: daysAgo(2, 4),
      description: "Eşya güvenlik birimine teslim edildi.",
      status: "ACTIVE",
      icon: "bag",
      image: "",
      submittedBy: "DEÜ Güvenlik Birimi",
    },
  ];

  const lostReports = [
    {
      id: 2001,
      userId: demoAccounts.student.id,
      title: "Siyah cüzdanımı kaybettim",
      category: "Cüzdan",
      color: "Siyah",
      material: "Deri",
      features: "Fermuarlı, içinde mavi kartlık olabilir.",
      faculty: "İİBF",
      location: "İİBF, zemin kat",
      lostAt: hoursAgo(5),
      description: "Son olarak giriş katında kullandım.",
      status: "OPEN",
      image: "",
    },
    {
      id: 2002,
      userId: demoAccounts.student.id,
      title: "Beyaz kulaklık kutusu",
      category: "Elektronik",
      color: "Beyaz",
      material: "Plastik",
      features: "Küçük beyaz kutu, kapağında ince bir çizik var.",
      faculty: "Mühendislik Fakültesi",
      location: "Mühendislik, B blok",
      lostAt: hoursAgo(12),
      description: "Derslikten çıkarken kayboldu.",
      status: "OPEN",
      image: "",
    },
  ];

  return {
    users: [demoAccounts.student, demoAccounts.staff].map(({ password, ...user }) => user),
    foundItems,
    lostReports,
    matches: [
      { id: 3001, lostId: 2001, foundId: 1001, ...scorePair(lostReports[0], foundItems[0]), createdAt: hoursAgo(2) },
      { id: 3002, lostId: 2002, foundId: 1002, ...scorePair(lostReports[1], foundItems[1]), createdAt: hoursAgo(1) },
    ],
    claims: [],
    notifications: [
      { id: 4001, matchId: 3001, userId: demoAccounts.student.id, type: "match", title: "Yeni bir olası eşleşme bulundu", message: "Siyah cüzdan ilanınızla benzerlik gösteren bir buluntu kaydı var.", createdAt: hoursAgo(2), read: false },
      { id: 4002, matchId: 3002, userId: demoAccounts.student.id, type: "match", title: "Yeni bir olası eşleşme bulundu", message: "Kulaklık ilanınıza benzer yeni bir kayıt eklendi.", createdAt: hoursAgo(1), read: false },
    ],
    matchingVersion: MATCHING_VERSION,
  };
}

function readDatabase() {
  const stored = localStorage.getItem(DATABASE_KEY);
  if (!stored) {
    const seed = createSeedData();
    localStorage.setItem(DATABASE_KEY, JSON.stringify(seed));
    return seed;
  }
  try {
    const parsed = JSON.parse(stored);
    if (!parsed || !Array.isArray(parsed.foundItems) || !Array.isArray(parsed.lostReports)) {
      throw new Error("Kayıt yapısı geçersiz.");
    }
    if (parsed.matchingVersion !== MATCHING_VERSION) {
      parsed.matches = (parsed.matches || []).map((match) => ({ ...match, visualScore: null }));
      parsed.matchingVersion = MATCHING_VERSION;
      localStorage.setItem(DATABASE_KEY, JSON.stringify(parsed));
    }
    return parsed;
  } catch (error) {
    throw new Error(`Yerel demo verileri okunamadı: ${error.message}`);
  }
}

let database;
function db() {
  if (!database) database = readDatabase();
  return database;
}

function persist() {
  localStorage.setItem(DATABASE_KEY, JSON.stringify(db()));
}

function currentUser() {
  const sessionId = localStorage.getItem(SESSION_KEY);
  if (!sessionId) return null;
  return db().users.find((user) => user.id === sessionId) || null;
}

function requireRole(role) {
  const user = currentUser();
  if (!user || user.role !== role) throw new Error("Bu işlem için uygun kullanıcı oturumu açık değil.");
  return user;
}

function nextId(collection) {
  return Math.max(Date.now(), ...collection.map((item) => Number(item.id) || 0)) + 1;
}

function imageColorCompatibility(left, right) {
  const normalize = (value) => (value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").toLocaleLowerCase("tr").trim();
  const leftColor = normalize(left);
  const rightColor = normalize(right);
  if (!leftColor || !rightColor) return null;
  if (leftColor === rightColor) return 100;
  if (["mavi|lacivert", "kirmizi|bordo"].some((pair) => pair.split("|").includes(leftColor) && pair.split("|").includes(rightColor))) return 70;
  return 0;
}

function visualSimilarity(lost, found) {
  const left = lost.imageFeatures;
  const right = found.imageFeatures;
  if (left && right) {
    const histogramIntersection = left.histogram.reduce((score, value, index) => score + Math.min(value, right.histogram[index]), 0) / 3;
    const hashDistance = left.hash.reduce((distance, bit, index) => distance + Number(bit !== right.hash[index]), 0);
    return Math.round((0.55 * (1 - hashDistance / 64) + 0.45 * histogramIntersection) * 100);
  }
  if (left) return imageColorCompatibility(left.dominantColor, found.color);
  if (right) return imageColorCompatibility(lost.color, right.dominantColor);
  return null;
}

function scorePair(lost, found, visualScore = null) {
  const weights = { visual: 40, category: 20, color: 5, features: 5, location: 15, time: 15 };
  if (visualScore === null) visualScore = visualSimilarity(lost, found);
  const normalize = (value) => (value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").toLocaleLowerCase("tr").trim().replace(/\s+/g, " ");
  const words = (value) => new Set(normalize(value).match(/[a-z0-9]+/g)?.filter((word) => word.length > 2 && !["ile", "ve", "kat", "giris", "cikis", "kampus", "fakultesi"].includes(word)) || []);
  const criterion = (score, max, available, status) => ({ score, max, available, status });
  const overlapScore = (left, right) => {
    const a = words(left);
    const b = words(right);
    if (!a.size || !b.size) return 0;
    return Math.round(5 * Math.min(1, [...a].filter((word) => b.has(word)).length / Math.min(a.size, b.size)));
  };
  const leftCategory = normalize(lost.category);
  const rightCategory = normalize(found.category);
  const relatedCategories = new Map([
    ["canta|cuzdan", 8],
    ["elektronik|ogrenci karti", 5],
    ["canta|giyim", 5],
  ]);
  const categoryPair = [leftCategory, rightCategory].sort().join("|");
  const categoryCompatible = !!leftCategory && !!rightCategory && (leftCategory === rightCategory || relatedCategories.has(categoryPair));
  const categoryPoints = leftCategory === rightCategory && leftCategory ? 20 : relatedCategories.get(categoryPair) || 0;
  const colorLeft = normalize(lost.color);
  const colorRight = normalize(found.color);
  const sameColorFamily = (["mavi|lacivert", "bordo|kirmizi"].some((pair) => pair.split("|").includes(colorLeft) && pair.split("|").includes(colorRight)));
  const colorPoints = !colorLeft || !colorRight ? 0 : colorLeft === colorRight ? 5 : sameColorFamily ? 3 : 0;
  const campusFor = (faculty, location) => {
    const facultyKey = normalize(faculty);
    const map = {
      iibf: "tinaztepe",
      "iktisadi ve idari bilimler fakultesi": "tinaztepe",
      "muhendislik fakultesi": "tinaztepe",
      "edebiyat fakultesi": "tinaztepe",
      "merkez kampus": "tinaztepe",
      "merkez kutuphane": "tinaztepe",
      "tip fakultesi": "inciralti",
    };
    if (map[facultyKey]) return map[facultyKey];
    const place = normalize(location);
    if (place.includes("tinaztepe")) return "tinaztepe";
    if (place.includes("inciralti")) return "inciralti";
    return "";
  };
  const leftFaculty = normalize(lost.faculty);
  const rightFaculty = normalize(found.faculty);
  const leftLocation = normalize(lost.location);
  const rightLocation = normalize(found.location);
  const leftCampus = campusFor(lost.faculty, lost.location);
  const rightCampus = campusFor(found.faculty, found.location);
  let locationPoints = 0;
  let locationAvailable = !!(leftFaculty || leftLocation) && !!(rightFaculty || rightLocation);
  let locationStatus = "missing";
  if ((leftFaculty && leftFaculty === rightFaculty) || (leftLocation && leftLocation === rightLocation)) {
    locationPoints = 15;
    locationStatus = "matched";
  } else if (leftCampus && rightCampus && leftCampus !== rightCampus) {
    locationPoints = 0;
    locationStatus = "mismatch";
  } else if (leftCampus && leftCampus === rightCampus) {
    const leftWords = words(lost.location);
    const rightWords = words(found.location);
    locationPoints = leftWords.size && rightWords.size && [...leftWords].some((word) => rightWords.has(word)) ? 10 : 5;
    locationStatus = "partial";
  } else {
    const leftWords = words(lost.location);
    const rightWords = words(found.location);
    if (leftWords.size && rightWords.size && [...leftWords].some((word) => rightWords.has(word))) {
      locationPoints = 10;
      locationStatus = "partial";
    } else {
      locationAvailable = false;
      locationStatus = "missing";
    }
  }
  const dateParts = (value) => {
    if (!value) return null;
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
    return parts.filter((part) => ["year", "month", "day"].includes(part.type)).map((part) => part.value).join("-");
  };
  const lostDay = dateParts(lost.lostAt);
  const foundDay = dateParts(found.foundAt);
  let timePoints = 0;
  let timeAvailable = !!lostDay && !!foundDay;
  let timeStatus = "missing";
  if (timeAvailable) {
    const difference = Math.abs(Date.parse(`${lostDay}T00:00:00Z`) - Date.parse(`${foundDay}T00:00:00Z`)) / 86400000;
    timePoints = difference === 0 ? 15 : difference === 1 ? 12 : difference <= 3 ? 8 : difference <= 7 ? 4 : 0;
    timeStatus = difference === 0 ? "matched" : difference <= 7 ? "partial" : "mismatch";
  }
  const featuresLeft = [lost.features, lost.description].filter(Boolean).join(" ");
  const featuresRight = [found.features, found.description].filter(Boolean).join(" ");
  const featuresAvailable = !!normalize(featuresLeft) && !!normalize(featuresRight);
  const breakdown = {
    visual: criterion(visualScore === null ? 0 : Math.round(Math.max(0, Math.min(100, visualScore)) * 40 / 100), 40, visualScore !== null, visualScore === null ? "missing" : visualScore >= 100 ? "matched" : visualScore > 0 ? "partial" : "mismatch"),
    category: criterion(categoryPoints, 20, !!leftCategory && !!rightCategory, !leftCategory || !rightCategory ? "missing" : leftCategory === rightCategory ? "matched" : categoryCompatible ? "partial" : "mismatch"),
    color: criterion(colorPoints, 5, !!colorLeft && !!colorRight, !colorLeft || !colorRight ? "missing" : colorPoints === 5 ? "matched" : colorPoints ? "partial" : "mismatch"),
    features: criterion(featuresAvailable ? overlapScore(featuresLeft, featuresRight) : 0, 5, featuresAvailable, !featuresAvailable ? "missing" : overlapScore(featuresLeft, featuresRight) === 5 ? "matched" : overlapScore(featuresLeft, featuresRight) ? "partial" : "mismatch"),
    location: criterion(locationPoints, 15, locationAvailable, locationStatus),
    time: criterion(timePoints, 15, timeAvailable, timeStatus),
  };
  const rawScore = Object.values(breakdown).reduce((sum, item) => sum + item.score, 0);
  const availableWeight = Object.values(breakdown).reduce((sum, item) => sum + (item.available ? item.max : 0), 0);
  const coverage = availableWeight;
  const score = categoryCompatible ? rawScore : 0;
  const missingCriteria = Object.keys(breakdown).filter((key) => !breakdown[key].available);
  const mismatchedCriteria = Object.keys(breakdown).filter((key) => breakdown[key].available && breakdown[key].status === "mismatch");
  return {
    score,
    rawScore,
    coverage,
    confidence: coverage < 70 ? "low" : coverage < 90 ? "medium" : "high",
    level: score >= 85 ? "very_strong" : score >= 70 ? "strong" : score >= 50 ? "possible" : "weak",
    matchedCriteria: Object.keys(breakdown).filter((key) => breakdown[key].available && breakdown[key].status === "matched"),
    missingCriteria,
    mismatchedCriteria,
    matchable: categoryCompatible,
    visualScore,
    breakdown,
  };
}

function notifyForMatch(lost, found, match) {
  const data = db();
  if (match.score < MATCH_THRESHOLD || data.notifications.some((item) => item.matchId === match.id)) return;
  data.notifications.unshift({
    id: nextId(data.notifications),
    matchId: match.id,
    userId: lost.userId,
    type: "match",
    title: "Yeni bir olası eşleşme bulundu",
    message: `${found.title} ilanı kayıp eşyanızla benzerlik gösteriyor.`,
    createdAt: new Date().toISOString(),
    read: false,
  });
}

function upsertMatch(lost, found) {
  const data = db();
  const existing = data.matches.find((item) => item.lostId === lost.id && item.foundId === found.id);
  const result = scorePair(lost, found);
  if (!result.matchable) {
    if (existing) data.matches.splice(data.matches.indexOf(existing), 1);
    return;
  }
  const match = existing || {
    id: nextId(data.matches),
    lostId: lost.id,
    foundId: found.id,
    createdAt: new Date().toISOString(),
  };
  Object.assign(match, result);
  if (!existing) data.matches.push(match);
  notifyForMatch(lost, found, match);
}

function extractImageFeatures(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const histogram = Array(48).fill(0);
      const colors = {};
      const neutralColors = {};
      let chromaticPixels = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        const red = pixels[index];
        const green = pixels[index + 1];
        const blue = pixels[index + 2];
        histogram[Math.floor(red / 16)] += 1;
        histogram[16 + Math.floor(green / 16)] += 1;
        histogram[32 + Math.floor(blue / 16)] += 1;

        const max = Math.max(red, green, blue) / 255;
        const min = Math.min(red, green, blue) / 255;
        const delta = max - min;
        const brightness = max;
        const saturation = max ? delta / max : 0;
        if (saturation < 0.18) {
          const color = brightness < 0.18 ? "Siyah" : brightness > 0.86 ? "Beyaz" : "Gri";
          neutralColors[color] = (neutralColors[color] || 0) + 1;
          continue;
        }

        chromaticPixels += 1;
        let hue = 0;
        if (delta) {
          if (max === red / 255) hue = (((green - blue) / 255 / delta) % 6) * 60;
          else if (max === green / 255) hue = ((blue - red) / 255 / delta + 2) * 60;
          else hue = ((red - green) / 255 / delta + 4) * 60;
        }
        if (hue < 0) hue += 360;
        const color = brightness < 0.55 && hue >= 15 && hue < 45 ? "Kahverengi"
          : hue < 15 || hue >= 345 ? "Kırmızı"
            : hue < 40 ? "Turuncu"
              : hue < 65 ? "Sarı"
                : hue < 165 ? "Yeşil"
                  : hue < 255 ? "Mavi"
                    : hue < 290 ? "Mor" : "Pembe";
        colors[color] = (colors[color] || 0) + 1;
      }
      const histogramTotals = [0, 0, 0];
      for (let index = 0; index < histogram.length; index += 1) histogramTotals[Math.floor(index / 16)] += histogram[index];
      for (let index = 0; index < histogram.length; index += 1) histogram[index] /= histogramTotals[Math.floor(index / 16)];

      const hashCanvas = document.createElement("canvas");
      hashCanvas.width = 9;
      hashCanvas.height = 8;
      const hashContext = hashCanvas.getContext("2d", { willReadFrequently: true });
      hashContext.drawImage(image, 0, 0, 9, 8);
      const gray = hashContext.getImageData(0, 0, 9, 8).data;
      const hash = [];
      for (let y = 0; y < 8; y += 1) {
        for (let x = 0; x < 8; x += 1) {
          const leftIndex = (y * 9 + x) * 4;
          const rightIndex = leftIndex + 4;
          const leftGray = gray[leftIndex] * 0.299 + gray[leftIndex + 1] * 0.587 + gray[leftIndex + 2] * 0.114;
          const rightGray = gray[rightIndex] * 0.299 + gray[rightIndex + 1] * 0.587 + gray[rightIndex + 2] * 0.114;
          hash.push(leftGray > rightGray);
        }
      }
      const dominantColor = chromaticPixels >= Object.values(neutralColors).reduce((sum, count) => sum + count, 0) * 0.05
        ? Object.keys(colors).reduce((best, color) => colors[color] > (colors[best] || 0) ? color : best, "")
        : Object.keys(neutralColors).reduce((best, color) => neutralColors[color] > (neutralColors[best] || 0) ? color : best, "");
      resolve({ histogram, hash, dominantColor: dominantColor || "Gri" });
    };
    image.onerror = () => reject(new Error("Yüklenen fotoğraf çözümlenemedi."));
    image.src = dataUrl;
  });
}

async function ensureDemoImageFeatures() {
  const data = db();
  let changed = false;
  for (const item of [...data.lostReports, ...data.foundItems]) {
    if (!item.image || item.imageFeatures) continue;
    item.imageFeatures = await extractImageFeatures(item.image);
    if (!item.color) item.color = item.imageFeatures.dominantColor;
    changed = true;
  }
  if (changed) persist();
}

async function refreshDemoMatches() {
  await ensureDemoImageFeatures();
  const data = db();
  for (const lost of data.lostReports.filter((item) => item.status === "OPEN")) {
    for (const found of data.foundItems.filter((item) => item.status === "ACTIVE")) {
      upsertMatch(lost, found);
    }
  }
  data.matchingVersion = MATCHING_VERSION;
  persist();
}

function createMatchesForLost(lost) {
  const data = db();
  for (const found of data.foundItems.filter((item) => item.status === "ACTIVE")) {
    upsertMatch(lost, found);
  }
}

function matchView(match) {
  const data = db();
  const lost = data.lostReports.find((item) => item.id === match.lostId);
  const found = data.foundItems.find((item) => item.id === match.foundId);
  const scored = lost && found ? scorePair(lost, found, match.visualScore ?? null) : null;
  return {
    ...match,
    ...(scored || {}),
    lost,
    found,
  };
}

function createCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    code = `DEU-${Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("")}`;
  } while (db().claims.some((claim) => claim.code === code));
  return code;
}

class MockApi {
  async login({ role, identity, password }) {
    const input = identity.trim();
    if (role === "student") {
      if (!input.toLocaleLowerCase("tr").endsWith("@ogr.deu.edu.tr")) {
        throw new Error("Öğrenci girişi @ogr.deu.edu.tr adresiyle yapılmalıdır.");
      }
      if (input.toLocaleLowerCase("tr") !== demoAccounts.student.email.toLocaleLowerCase("tr") || password !== demoAccounts.student.password) {
        throw new Error("Demo öğrenci bilgileri hatalı. Örnek giriş bilgilerini kullanın.");
      }
    } else if (input.toLocaleLowerCase("tr") !== demoAccounts.staff.username || password !== demoAccounts.staff.password) {
      throw new Error("Demo güvenlik bilgileri hatalı. Örnek giriş bilgilerini kullanın.");
    }
    const user = db().users.find((item) => item.id === (role === "student" ? demoAccounts.student.id : demoAccounts.staff.id));
    if (!user) throw new Error("Demo kullanıcı kaydı bulunamadı.");
    localStorage.setItem(SESSION_KEY, user.id);
    return user;
  }

  async getSession() {
    return currentUser();
  }

  async logout() {
    localStorage.removeItem(SESSION_KEY);
  }

  async getDashboard(userId) {
    await refreshDemoMatches();
    const data = db();
    if (currentUser()?.role === "student") {
      const reports = data.lostReports.filter((item) => item.userId === userId && item.status !== "DELETED");
      const matches = data.matches
        .filter((match) => match.score >= MATCH_THRESHOLD && reports.some((report) => report.id === match.lostId && report.status === "OPEN") && data.foundItems.find((found) => found.id === match.foundId)?.status === "ACTIVE")
        .map(matchView);
      return {
        lostCount: reports.filter((item) => item.status !== "DELIVERED").length,
        matchCount: matches.length,
        claimCount: data.claims.filter((claim) => claim.userId === userId && claim.status === "PENDING").length,
        foundCount: data.foundItems.filter((item) => item.status === "ACTIVE").length,
        matches,
        recentFound: data.foundItems.filter((item) => item.status === "ACTIVE").slice(0, 3),
      };
    }
    const active = data.foundItems.filter((item) => item.status === "ACTIVE");
    const pending = data.claims.filter((claim) => claim.status === "PENDING");
    return {
      foundCount: active.length,
      matchCount: data.matches.filter((match) => match.score >= MATCH_THRESHOLD && data.lostReports.find((item) => item.id === match.lostId)?.status === "OPEN" && data.foundItems.find((item) => item.id === match.foundId)?.status === "ACTIVE").length,
      claimCount: pending.length,
      lostCount: data.lostReports.filter((item) => item.status === "OPEN" || item.status === "CLAIM_PENDING").length,
      recentFound: active.slice(0, 3),
    };
  }

  async getFoundItems(filters = {}) {
    requireRole("student");
    return db().foundItems
      .filter((item) => item.status === "ACTIVE")
      .filter((item) => !filters.category || item.category === filters.category)
      .filter((item) => !filters.faculty || item.faculty === filters.faculty)
      .filter((item) => !filters.dateFrom || new Date(item.foundAt) >= new Date(filters.dateFrom))
      .filter((item) => !filters.dateTo || new Date(item.foundAt) <= new Date(`${filters.dateTo}T23:59:59`))
      .filter((item) => !filters.query || `${item.title} ${item.features} ${item.location}`.toLocaleLowerCase("tr").includes(filters.query.toLocaleLowerCase("tr")))
      .sort((a, b) => new Date(b.foundAt) - new Date(a.foundAt));
  }

  async getMyReports(userId) {
    requireRole("student");
    return db().lostReports.filter((item) => item.userId === userId && !item.claimOnly && item.status !== "DELETED").sort((a, b) => new Date(b.lostAt) - new Date(a.lostAt));
  }

  async deleteLostReport(reportId, userId) {
    const user = requireRole("student");
    const report = db().lostReports.find((item) => item.id === Number(reportId));
    if (!report || report.userId !== user.id || userId !== user.id) throw new Error("Kayıp ilanı bulunamadı.");
    if (report.status !== "OPEN") throw new Error("Yalnızca açık ve teslim talebi olmayan kayıp ilanları silinebilir.");
    report.status = "DELETED";
    const matchIds = new Set(db().matches.filter((match) => match.lostId === report.id).map((match) => match.id));
    db().notifications = db().notifications.filter((notification) => !matchIds.has(notification.matchId));
    persist();
  }

  async getMatches(userId) {
    requireRole("student");
    await refreshDemoMatches();
    const data = db();
    return data.matches
      .filter((match) => match.score >= MATCH_THRESHOLD)
      .filter((match) => data.lostReports.some((lost) => lost.id === match.lostId && lost.userId === userId && lost.status === "OPEN"))
      .filter((match) => data.foundItems.find((found) => found.id === match.foundId)?.status === "ACTIVE")
      .map(matchView)
      .sort((a, b) => b.score - a.score);
  }

  async getNotifications(userId) {
    requireRole("student");
    await refreshDemoMatches();
    const data = db();
    return data.notifications
      .filter((item) => item.userId === userId)
      .map((item) => ({ ...item, match: matchView(data.matches.find((match) => match.id === item.matchId) || {}) }))
      .filter((item) => item.match?.score >= MATCH_THRESHOLD && item.match.lost?.status === "OPEN" && item.match.found?.status === "ACTIVE")
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async markNotificationsRead(userId) {
    requireRole("student");
    db().notifications.filter((item) => item.userId === userId).forEach((item) => { item.read = true; });
    persist();
  }

  async getClaims(userId) {
    requireRole("student");
    return db().claims
      .filter((claim) => claim.userId === userId)
      .map((claim) => ({ ...claim, found: db().foundItems.find((item) => item.id === claim.foundId) }))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async getStaffFoundItems() {
    requireRole("staff");
    return db().foundItems.filter((item) => item.status !== "DELETED").sort((a, b) => new Date(b.foundAt) - new Date(a.foundAt));
  }

  async deleteFoundItem(itemId) {
    const user = requireRole("staff");
    const item = db().foundItems.find((found) => found.id === Number(itemId));
    if (!item || item.submittedBy !== user.name) throw new Error("Buluntu ilanı bulunamadı.");
    if (item.status !== "ACTIVE") throw new Error("Yalnızca aktif ve teslim talebi olmayan buluntu ilanları silinebilir.");
    item.status = "DELETED";
    const matchIds = new Set(db().matches.filter((match) => match.foundId === item.id).map((match) => match.id));
    db().notifications = db().notifications.filter((notification) => !matchIds.has(notification.matchId));
    persist();
  }

  async getDeliveredFoundItems() {
    requireRole("staff");
    return db().foundItems
      .filter((item) => item.status === "DELIVERED")
      .sort((a, b) => new Date(b.foundAt) - new Date(a.foundAt));
  }

  async getStaffMatches() {
    requireRole("staff");
    await refreshDemoMatches();
    return db().matches.map(matchView)
      .filter((match) => match.score >= MATCH_THRESHOLD && match.found?.status === "ACTIVE" && match.lost?.status === "OPEN")
      .sort((a, b) => b.score - a.score);
  }

  async getPendingClaims() {
    requireRole("staff");
    return db().claims
      .filter((claim) => claim.status === "PENDING")
      .map((claim) => ({
        ...claim,
        found: db().foundItems.find((item) => item.id === claim.foundId),
        lost: db().lostReports.find((item) => item.id === claim.lostId),
      }))
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }

  async createLostReport(payload, userId) {
    requireRole("student");
    await ensureDemoImageFeatures();
    const imageFeatures = payload.image ? await extractImageFeatures(payload.image) : null;
    const lost = {
      id: nextId(db().lostReports),
      userId,
      title: payload.title.trim(),
      category: payload.category,
      color: payload.color.trim() || imageFeatures?.dominantColor || "",
      material: (payload.material || "").trim(),
      features: payload.features.trim(),
      faculty: payload.faculty,
      location: payload.location.trim(),
      lostAt: payload.lostAt,
      description: payload.description.trim(),
      status: "OPEN",
      image: payload.image || "",
      imageFeatures,
    };
    db().lostReports.unshift(lost);
    createMatchesForLost(lost);
    persist();
    return lost;
  }

  async createFoundItem(payload) {
    const user = requireRole("staff");
    await ensureDemoImageFeatures();
    const imageFeatures = payload.image ? await extractImageFeatures(payload.image) : null;
    const found = {
      id: nextId(db().foundItems),
      createdBy: user.id,
      title: payload.title.trim(),
      category: payload.category,
      color: payload.color.trim() || imageFeatures?.dominantColor || "",
      material: (payload.material || "").trim(),
      features: payload.features.trim(),
      faculty: payload.faculty,
      location: payload.location.trim(),
      foundAt: payload.foundAt,
      description: payload.description.trim(),
      status: "ACTIVE",
      icon: payload.icon || "box",
      image: payload.image || "",
      imageFeatures,
      submittedBy: user.name,
    };
    db().foundItems.unshift(found);
    createMatchesForLostReports(found);
    persist();
    return found;
  }

  async createClaim(matchId, userId) {
    requireRole("student");
    await refreshDemoMatches();
    const match = db().matches.find((item) => item.id === Number(matchId));
    if (!match) throw new Error("Eşleşme bulunamadı.");
    if (match.score < MATCH_THRESHOLD) throw new Error("Bu eşleşmenin puanı teslim talebi için yeterli değil.");
    const lost = db().lostReports.find((item) => item.id === match.lostId);
    const found = db().foundItems.find((item) => item.id === match.foundId);
    if (lost?.userId !== userId) throw new Error("Bu eşleşme size ait değil.");
    if (lost.status !== "OPEN" || found?.status !== "ACTIVE") throw new Error("Bu ilan için yeni teslim talebi oluşturulamıyor.");
    if (db().claims.some((claim) => claim.matchId === match.id && claim.status === "PENDING")) {
      throw new Error("Bu eşleşme için bekleyen bir teslim talebiniz var.");
    }
    const claim = {
      id: nextId(db().claims),
      matchId: match.id,
      lostId: lost.id,
      foundId: found.id,
      userId,
      code: createCode(),
      status: "PENDING",
      createdAt: new Date().toISOString(),
    };
    db().claims.unshift(claim);
    found.status = "CLAIMED";
    lost.status = "CLAIM_PENDING";
    persist();
    return { ...claim, found };
  }

  async createFoundItemClaim(foundId, userId) {
    const user = requireRole("student");
    if (userId !== user.id) throw new Error("Bu işlem için uygun kullanıcı oturumu açık değil.");
    const found = db().foundItems.find((item) => item.id === Number(foundId) && item.status === "ACTIVE");
    if (!found) throw new Error("Aktif buluntu ilanı bulunamadı.");
    const lost = {
      id: nextId(db().lostReports),
      userId: user.id,
      title: `${found.title} için doğrudan teslim talebi`.slice(0, 120),
      category: found.category,
      color: found.color,
      material: found.material,
      features: found.features,
      faculty: found.faculty,
      location: found.location,
      lostAt: found.foundAt,
      description: found.description,
      status: "CLAIM_PENDING",
      claimOnly: true,
    };
    const match = {
      id: nextId(db().matches),
      lostId: lost.id,
      foundId: found.id,
      score: 0,
      visualScore: null,
      createdAt: new Date().toISOString(),
    };
    const claim = {
      id: nextId(db().claims),
      matchId: match.id,
      lostId: lost.id,
      foundId: found.id,
      userId,
      code: createCode(),
      status: "PENDING",
      createdAt: new Date().toISOString(),
    };
    db().lostReports.unshift(lost);
    db().matches.push(match);
    db().claims.unshift(claim);
    found.status = "CLAIMED";
    persist();
    return { ...claim, found, lost };
  }

  async cancelClaim(claimId, userId) {
    requireRole("student");
    const claim = db().claims.find((item) => item.id === Number(claimId) && item.userId === userId);
    if (!claim || claim.status !== "PENDING") throw new Error("Yalnızca bekleyen teslim talepleri iptal edilebilir.");
    claim.status = "CANCELLED";
    const found = db().foundItems.find((item) => item.id === claim.foundId);
    const lost = db().lostReports.find((item) => item.id === claim.lostId);
    if (found) found.status = "ACTIVE";
    if (lost) lost.status = lost.claimOnly ? "DELETED" : "OPEN";
    persist();
  }

  async verifyDelivery(code) {
    requireRole("staff");
    const claim = db().claims.find((item) => item.code === code.trim().toUpperCase());
    if (!claim || claim.status !== "PENDING") throw new Error("Teslim kodu hatalı veya daha önce kullanılmış.");
    const found = db().foundItems.find((item) => item.id === claim.foundId);
    const lost = db().lostReports.find((item) => item.id === claim.lostId);
    if (!found || !lost || found.status !== "CLAIMED" || lost.status !== "CLAIM_PENDING") {
      throw new Error("İlan durumu teslimata uygun değil.");
    }
    claim.status = "DELIVERED";
    claim.deliveredAt = new Date().toISOString();
    found.status = "DELIVERED";
    lost.status = lost.claimOnly ? "DELETED" : "DELIVERED";
    persist();
    return { claim, found, lost };
  }
}

function createMatchesForLostReports(found) {
  const data = db();
  for (const lost of data.lostReports.filter((item) => item.status === "OPEN")) {
    upsertMatch(lost, found);
  }
}

function responseData(response) {
  if (!response.ok) {
    return response.json().catch(() => ({})).then((body) => {
      const detail = body.detail;
      const message = Array.isArray(detail)
        ? detail.map((entry) => entry.msg).join(" ")
        : detail || body.message || `Sunucu isteği başarısız oldu (${response.status}).`;
      const error = new Error(message);
      error.status = response.status;
      throw error;
    });
  }
  if (response.status === 204) return Promise.resolve(null);
  return response.json();
}

function mapRemoteUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.display_name,
    role: user.role === "student" ? "student" : "staff",
  };
}

function mapRemoteItem(item, type) {
  const isLost = type === "lost";
  const base = document.querySelector('meta[name="deu-api-base"]')?.content.trim().replace(/\/+$/, "") || "";
  const image = item.image_url ? new URL(item.image_url, `${base || window.location.origin}/`).href : "";
  return {
    id: item.id,
    createdBy: item.created_by,
    title: item.title,
    category: item.category,
    color: item.color || "",
    material: item.material || "",
    features: item.description || "",
    description: item.description || "",
    faculty: item.faculty || "",
    location: item.location || "",
    [isLost ? "lostAt" : "foundAt"]: item[isLost ? "lost_at" : "found_at"],
    status: item.status,
    image,
    icon: item.category === "Cüzdan" ? "wallet" : item.category === "Elektronik" ? "headphones" : "box",
  };
}

function mapRemoteBreakdown(breakdown = {}) {
  const weights = { visual: 40, category: 20, color: 5, features: 5, location: 15, time: 15 };
  return Object.fromEntries(Object.entries(weights).map(([key, max]) => [
    key,
    breakdown[key] || { score: 0, max, available: false, status: "missing" },
  ]));
}

function mapRemoteMatch(row) {
  const lost = row.lost ? mapRemoteItem(row.lost, "lost") : { id: row.lost_id, title: row.lost_title };
  const found = row.found ? mapRemoteItem(row.found, "found") : { id: row.found_id, title: row.found_title, image: row.found_image_url || "" };
  return {
    ...row,
    lostId: row.lost_id,
    foundId: row.found_id,
    score: row.score,
    visualScore: row.visual_score,
    coverage: row.coverage || 0,
    confidence: row.confidence || "low",
    level: row.level || "weak",
    missingCriteria: row.missing_criteria || [],
    mismatchedCriteria: row.mismatched_criteria || [],
    matchedCriteria: row.matched_criteria || [],
    breakdown: mapRemoteBreakdown(row.breakdown),
    lost,
    found,
  };
}

class FastApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.mode = "remote";
  }

  async request(path, options = {}) {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      credentials: "include",
      headers: options.body instanceof FormData
        ? options.headers
        : { "Content-Type": "application/json", ...options.headers },
    });
    return responseData(response);
  }

  async login({ role, identity, password }) {
    const result = await this.request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: identity.trim(), password, account_type: role === "student" ? "student" : "staff" }),
    });
    this.session = mapRemoteUser(result.user);
    return this.session;
  }

  async getSession() {
    try {
      const result = await this.request("/auth/me");
      this.session = mapRemoteUser(result.user);
      return this.session;
    } catch (error) {
      if (error.status === 401) {
        this.session = null;
        return null;
      }
      throw error;
    }
  }

  async logout() {
    await this.request("/auth/logout", { method: "POST" });
    this.session = null;
  }

  async getFoundItems(filters = {}) {
    const params = new URLSearchParams();
    if (filters.faculty) params.set("faculty", filters.faculty);
    if (filters.category) params.set("category", filters.category);
    if (filters.dateFrom) params.set("date_from", filters.dateFrom);
    if (filters.dateTo) params.set("date_to", `${filters.dateTo}T23:59:59`);
    const query = params.toString();
    const rows = await this.request(`/found-items${query ? `?${query}` : ""}`);
    return rows
      .map((item) => mapRemoteItem(item, "found"))
      .filter((item) => !filters.query || `${item.title} ${item.features} ${item.location}`.toLocaleLowerCase("tr").includes(filters.query.toLocaleLowerCase("tr")));
  }

  async getMyReports() {
    return (await this.request("/lost-reports")).map((item) => mapRemoteItem(item, "lost"));
  }

  async deleteLostReport(reportId) {
    await this.request(`/lost-reports/${reportId}`, { method: "DELETE" });
  }

  async hydrateMatches(path) {
    return (await this.request(path)).map(mapRemoteMatch);
  }

  async getMatches() {
    return this.hydrateMatches("/matches");
  }

  async getNotifications() {
    return (await this.request("/notifications")).map((item) => ({
      ...item,
      createdAt: item.created_at,
      matchId: item.match?.id,
      match: item.match ? mapRemoteMatch(item.match) : null,
    }));
  }

  async markNotificationsRead() {
    await this.request("/notifications/read", { method: "POST" });
  }

  async getClaims() {
    const rows = await this.request("/claims/mine");
    const foundItems = await this.request("/found-items").then((items) => items.map((item) => mapRemoteItem(item, "found")));
    return rows.map((claim) => ({
      ...claim,
      foundId: claim.found_item_id,
      lostId: null,
      code: claim.delivery_code || "",
      createdAt: claim.created_at,
      deliveredAt: claim.delivered_at,
      found: claim.found
        ? mapRemoteItem(claim.found, "found")
        : foundItems.find((item) => item.id === claim.found_item_id) || { title: claim.found_title },
      lost: { title: claim.lost_title },
    }));
  }

  async getStaffFoundItems() {
    return (await this.request("/found-items")).map((item) => mapRemoteItem(item, "found"));
  }

  async deleteFoundItem(itemId) {
    await this.request(`/found-items/${itemId}`, { method: "DELETE" });
  }

  async getDeliveredFoundItems() {
    return (await this.getStaffFoundItems()).filter((item) => item.status === "DELIVERED");
  }

  async getStaffMatches() {
    return (await this.hydrateMatches("/matches/all")).filter((match) => match.score >= MATCH_THRESHOLD);
  }

  async getPendingClaims() {
    const claims = await this.request("/claims/pending");
    return claims.map((claim) => ({
      ...claim,
      userId: claim.student_email,
      userName: claim.student_name,
      found: { title: claim.found_title },
      lost: { title: claim.lost_title },
      createdAt: claim.created_at,
      code: "",
    }));
  }

  async getDashboard(userId) {
    if (this.session?.role === "student") {
      const [reports, found, matches, claims] = await Promise.all([
        this.getMyReports(),
        this.getFoundItems(),
        this.getMatches(),
        this.getClaims(),
      ]);
      return {
        lostCount: reports.filter((item) => item.status !== "DELIVERED").length,
        matchCount: matches.length,
        claimCount: claims.filter((item) => item.status === "PENDING").length,
        foundCount: found.length,
        matches,
        recentFound: found.slice(0, 3),
      };
    }
    const [reports, found, matches, claims] = await Promise.all([
      this.request("/lost-reports"),
      this.getStaffFoundItems(),
      this.getStaffMatches(),
      this.getPendingClaims(),
    ]);
    return {
      foundCount: found.filter((item) => item.status === "ACTIVE").length,
      matchCount: matches.length,
      claimCount: claims.length,
      lostCount: reports.filter((item) => item.status === "OPEN" || item.status === "CLAIM_PENDING").length,
      recentFound: found.filter((item) => item.status === "ACTIVE").slice(0, 3),
    };
  }

  async createItem(path, payload, dateField) {
    const form = new FormData();
    form.append("title", payload.title);
    form.append("category", payload.category);
    form.append("color", payload.color || "");
    form.append("material", payload.material || "");
    form.append("faculty", payload.faculty || "");
    form.append("location", payload.location);
    form.append(dateField, payload[dateField === "lost_at" ? "lostAt" : "foundAt"]);
    form.append("description", [payload.features, payload.description].filter(Boolean).join(" · "));
    if (payload.image) {
      const image = await fetch(payload.image).then((response) => response.blob());
      form.append("image", image, "item-photo.jpg");
    }
    const result = await this.request(path, { method: "POST", body: form });
    return mapRemoteItem(result.data, dateField === "lost_at" ? "lost" : "found");
  }

  async createLostReport(payload) {
    return this.createItem("/lost-reports", payload, "lost_at");
  }

  async createFoundItem(payload) {
    return this.createItem("/found-items", payload, "found_at");
  }

  async createClaim(matchId) {
    const result = await this.request(`/matches/${matchId}/claims`, { method: "POST" });
    const claim = result.data;
    return {
      ...claim,
      foundId: claim.found_item_id,
      code: claim.delivery_code,
      createdAt: claim.created_at,
      found: { title: claim.found_title },
      lost: { title: claim.lost_title },
    };
  }

  async createFoundItemClaim(foundId) {
    const result = await this.request(`/found-items/${foundId}/claims`, { method: "POST" });
    const claim = result.data;
    return {
      ...claim,
      foundId: claim.found_item_id,
      code: claim.delivery_code,
      createdAt: claim.created_at,
      found: { title: claim.found_title },
      lost: { title: claim.lost_title },
    };
  }

  async cancelClaim(claimId) {
    await this.request(`/claims/${claimId}/cancel`, { method: "POST" });
  }

  async verifyDelivery(code) {
    const result = await this.request("/claims/verify", {
      method: "POST",
      body: JSON.stringify({ delivery_code: code.trim().toUpperCase() }),
    });
    const claim = result.data;
    const found = { id: claim.found_item_id, title: claim.found_title, status: "DELIVERED" };
    const lost = { title: claim.lost_title, status: "DELIVERED" };
    return { claim, found, lost };
  }
}

const apiBaseUrl = document.querySelector('meta[name="deu-api-base"]')?.content.trim();
export const api = apiBaseUrl ? new FastApiClient(apiBaseUrl) : new MockApi();
api.mode = apiBaseUrl ? "remote" : "demo";


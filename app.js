const SABAH_BOUNDS = [
  [115.0, 3.7],
  [119.6, 7.6],
];

const DEFAULT_CENTER = [116.8, 5.8];
const CONFIG_TOKEN = window.JENDELA_CONFIG?.mapboxToken ?? "";
const GOOGLE_SHEET_SYNC_SECONDS = window.JENDELA_CONFIG?.googleSheetSyncSeconds ?? 60;
const TRAFFIC_LABELS = {
  red: "Pending",
  yellow: "In progress",
  green: "Complete",
};
const KNOWN_TRAFFIC_STATUSES = ["red", "yellow", "green"];

const state = {
  map: null,
  sites: null,
  selectedSiteId: null,
  layersAdded: false,
};

const elements = {
  statusFilter: document.querySelector("#statusFilter"),
  searchInput: document.querySelector("#searchInput"),
  siteList: document.querySelector("#siteList"),
  resetMapButton: document.querySelector("#resetMapButton"),
  syncSheetButton: document.querySelector("#syncSheetButton"),
  syncStatus: document.querySelector("#syncStatus"),
  mapError: document.querySelector("#mapError"),
  totalSites: document.querySelector("#totalSites"),
  greenSites: document.querySelector("#greenSites"),
  yellowSites: document.querySelector("#yellowSites"),
  redSites: document.querySelector("#redSites"),
};

function showMapError(message) {
  elements.mapError.hidden = false;
  elements.mapError.textContent = message;
}

function hideMapError() {
  elements.mapError.hidden = true;
  elements.mapError.textContent = "";
}

function showMapNotice(message) {
  elements.mapError.hidden = false;
  elements.mapError.textContent = message;
  window.setTimeout(hideMapError, 4500);
}

async function loadJson(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`Could not load ${path}`);
  }
  return response.json();
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return entities[char];
  });
}

function getTrafficStatus(feature) {
  return feature.properties.traffic_status || "red";
}

function isOtherTrafficStatus(feature) {
  return !KNOWN_TRAFFIC_STATUSES.includes(getTrafficStatus(feature));
}

function getTrafficLabel(feature) {
  const status = getTrafficStatus(feature);
  return feature.properties.traffic_label || TRAFFIC_LABELS[status] || "Not started";
}

function getStatusOptions(selectedStatus) {
  return Object.entries(TRAFFIC_LABELS)
    .map(([status, label]) => {
      const selected = status === selectedStatus ? " selected" : "";
      return `<option value="${status}"${selected}>${label}</option>`;
    })
    .join("");
}

function getFilteredFeatures() {
  if (!state.sites) return [];

  const status = elements.statusFilter.value;
  const search = elements.searchInput.value.trim().toLowerCase();

  return state.sites.features.filter((feature) => {
    const props = feature.properties;
    const statusMatch =
      status === "all" ||
      getTrafficStatus(feature) === status ||
      (status === "other" && isOtherTrafficStatus(feature));
    const searchText = `${props.name} ${props.site_id} ${props.district}`.toLowerCase();
    return statusMatch && (!search || searchText.includes(search));
  });
}

function getSortedFeatures(features) {
  return [...features].sort((first, second) => {
    return String(first.properties.name ?? "").localeCompare(
      String(second.properties.name ?? ""),
      undefined,
      { sensitivity: "base" },
    );
  });
}

function updateStats() {
  const features = state.sites?.features ?? [];

  elements.totalSites.textContent = features.length;
  elements.greenSites.textContent = features.filter(
    (feature) => getTrafficStatus(feature) === "green",
  ).length;
  elements.yellowSites.textContent = features.filter(
    (feature) => getTrafficStatus(feature) === "yellow",
  ).length;
  elements.redSites.textContent = features.filter(
    (feature) => getTrafficStatus(feature) === "red",
  ).length;
}

function updateMapData() {
  if (state.map?.getSource("sites")) {
    state.map.getSource("sites").setData(state.sites);
  }

  updateStats();
  renderSiteList();
}

async function refreshSitesFromServer() {
  state.sites = await loadJson(`api/geojson.php?dataset=sites&ts=${Date.now()}`);
  updateMapData();
}

async function syncGoogleSheet({ silent = false } = {}) {
  if (!silent) {
    elements.syncStatus.textContent = "Refreshing from Google Sheet...";
  }

  try {
    await refreshSitesFromServer();
    elements.syncStatus.textContent = "Progress refreshed from Google Sheet.";
  } catch (error) {
    elements.syncStatus.textContent = error.message;
  }
}

function updateLocalSiteStatus(siteId, status) {
  const feature = findSiteById(siteId);

  if (!feature) {
    return;
  }

  feature.properties.traffic_status = status;
  feature.properties.traffic_label = TRAFFIC_LABELS[status] || "Pending";
  feature.properties.progress_source = "dashboard";

  if (state.map?.getSource("sites")) {
    state.map.getSource("sites").setData(state.sites);
  }

  updateStats();
}

function updateVisibleStatus(container, status) {
  const statusPill = container?.querySelector(".status-pill.traffic");

  if (!statusPill) {
    return;
  }

  statusPill.classList.remove("red", "yellow", "green");
  statusPill.classList.add(status);
  statusPill.textContent = TRAFFIC_LABELS[status] || "Pending";
}

async function saveSiteStatus(siteId, status, statusElement) {
  const feature = findSiteById(siteId);
  const previousStatus = feature ? getTrafficStatus(feature) : null;
  const messageElement = statusElement
    ?.closest(".site-status-editor, .popup-form")
    ?.querySelector(".status-save-message, .popup-save-status");
  const statusContainer = statusElement?.closest(".site-card, .popup-form");

  statusElement.disabled = true;
  if (messageElement) {
    messageElement.textContent = "Saving to Google Sheet...";
  }

  updateLocalSiteStatus(siteId, status);
  updateVisibleStatus(statusContainer, status);

  try {
    const response = await fetch("api/update-progress.php", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ site_id: siteId, status }),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.ok !== true) {
      throw new Error(data.error || "Could not update Google Sheet.");
    }

    if (messageElement) {
      messageElement.textContent = "Saved to Google Sheet.";
    }
  } catch (error) {
    if (previousStatus) {
      updateLocalSiteStatus(siteId, previousStatus);
      updateVisibleStatus(statusContainer, previousStatus);
      statusElement.value = previousStatus;
    }

    if (messageElement) {
      messageElement.textContent = error.message;
    }
  } finally {
    statusElement.disabled = false;
  }
}

function createPopup(feature) {
  const props = feature.properties;
  const trafficStatus = getTrafficStatus(feature);

  return new mapboxgl.Popup({ offset: 18, maxWidth: "320px" }).setHTML(`
    <div class="popup-form" data-site-id="${escapeHtml(props.site_id)}">
      <p class="popup-title">${escapeHtml(props.name)}</p>
      <p class="popup-meta">
        ${escapeHtml(props.site_id)}<br>
        ${escapeHtml(props.district)}
      </p>
      <span class="status-pill traffic ${trafficStatus}">${escapeHtml(getTrafficLabel(feature))}</span>
      <label for="popup-status-${escapeHtml(props.site_id)}">Update progress</label>
      <select id="popup-status-${escapeHtml(props.site_id)}" data-status-select data-site-id="${escapeHtml(props.site_id)}">
        ${getStatusOptions(trafficStatus)}
      </select>
      <p class="popup-save-status">Change status here to update Google Sheet.</p>
    </div>
  `);
}

function findSiteById(siteId) {
  return state.sites.features.find((feature) => feature.properties.site_id === siteId);
}

function openSitePopup(feature) {
  const popup = createPopup(feature);
  popup.setLngLat(feature.geometry.coordinates).addTo(state.map);
}

function focusSite(feature) {
  const currentFeature = findSiteById(feature.properties.site_id) || feature;
  state.selectedSiteId = currentFeature.properties.site_id;
  const coordinates = currentFeature.geometry.coordinates;

  state.map.flyTo({
    center: coordinates,
    zoom: 11.5,
    essential: true,
  });

  openSitePopup(currentFeature);
  renderSiteList();
}

function renderSiteList() {
  const features = getSortedFeatures(getFilteredFeatures());
  elements.siteList.replaceChildren();

  if (!features.length) {
    const empty = document.createElement("p");
    empty.className = "intro";
    empty.textContent = "No sites match the current filters.";
    elements.siteList.append(empty);
    return;
  }

  for (const feature of features) {
    const props = feature.properties;
    const trafficStatus = getTrafficStatus(feature);
    const trafficLabel = getTrafficLabel(feature);
    const card = document.createElement("article");
    card.className = "site-card";
    if (props.site_id === state.selectedSiteId) {
      card.classList.add("is-selected");
    }

    card.innerHTML = `
      <span class="traffic-dot ${trafficStatus}" aria-hidden="true"></span>
      <button class="site-card-main" type="button">
        <h3>${escapeHtml(props.name)}</h3>
        <p>${escapeHtml(props.site_id)} - ${escapeHtml(props.district)}</p>
        <p>${escapeHtml(props.technology)} - ${escapeHtml(props.operator)}</p>
        <span class="status-pill traffic ${trafficStatus}">${escapeHtml(trafficLabel)}</span>
      </button>
      <div class="site-status-editor">
        <label for="status-${escapeHtml(props.site_id)}">Update progress</label>
        <select id="status-${escapeHtml(props.site_id)}" data-status-select data-site-id="${escapeHtml(props.site_id)}">
          ${getStatusOptions(trafficStatus)}
        </select>
        <p class="status-save-message">Change status here to update Google Sheet.</p>
      </div>
    `;

    card.querySelector(".site-card-main").addEventListener("click", () => focusSite(feature));
    elements.siteList.append(card);
  }
}

function updateMapFilters() {
  const siteIds = getFilteredFeatures().map((feature) => feature.properties.site_id);

  if (state.map?.getLayer("site-points")) {
    state.map.setFilter("site-points", ["in", ["get", "site_id"], ["literal", siteIds]]);
  }

  renderSiteList();
}

function addMapLayers(sabahBoundary, sites) {
  if (state.layersAdded) {
    return;
  }

  if (!sites.features?.length) {
    showMapError("No site coordinates were loaded.");
    return;
  }

  state.layersAdded = true;

  state.map.addSource("sabah-boundary", {
    type: "geojson",
    data: sabahBoundary,
  });

  state.map.addLayer({
    id: "sabah-fill",
    type: "fill",
    source: "sabah-boundary",
    paint: {
      "fill-color": "#1f8f65",
      "fill-opacity": 0.12,
    },
  });

  state.map.addLayer({
    id: "sabah-outline",
    type: "line",
    source: "sabah-boundary",
    paint: {
      "line-color": "#116148",
      "line-width": 2,
    },
  });

  state.map.addSource("sites", {
    type: "geojson",
    data: sites,
  });

  state.map.addLayer({
    id: "site-points",
    type: "circle",
    source: "sites",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 3.5, 10, 7, 13, 10],
      "circle-color": [
        "match",
        ["get", "traffic_status"],
        "green",
        "#1f8f65",
        "yellow",
        "#d9a21b",
        "red",
        "#d94a38",
        "#d94a38",
      ],
      "circle-stroke-color": "#1b1f23",
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 5, 0.8, 10, 1.2],
      "circle-opacity": 0.95,
    },
  });

  showMapNotice(`${sites.features.length} site points loaded.`);

  state.map.on("click", "site-points", (event) => {
    const feature = event.features[0];
    focusSite(feature);
  });

  state.map.on("mouseenter", "site-points", () => {
    state.map.getCanvas().style.cursor = "pointer";
  });

  state.map.on("mouseleave", "site-points", () => {
    state.map.getCanvas().style.cursor = "";
  });
}

async function initializeMap(token) {
  if (!token) {
    showMapError("Add MAPBOX_TOKEN to the .env file to load the Sabah site map.");
    return;
  }

  hideMapError();
  mapboxgl.accessToken = token;

  if (state.map) {
    state.map.remove();
  }

  state.layersAdded = false;

  state.map = new mapboxgl.Map({
    container: "map",
    style: "mapbox://styles/mapbox/light-v11",
    center: DEFAULT_CENTER,
    zoom: 6.8,
    maxBounds: SABAH_BOUNDS,
  });

  state.map.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), "top-right");
  state.map.fitBounds(SABAH_BOUNDS, { padding: 34, duration: 0 });

  const dataPromise = Promise.all([
    loadJson("api/geojson.php?dataset=sabah"),
    loadJson("api/geojson.php?dataset=sites"),
  ]);

  try {
    const [sabahBoundary, sites] = await dataPromise;
    state.sites = sites;

    const renderLayers = () => {
      addMapLayers(sabahBoundary, sites);
      updateStats();
      renderSiteList();
    };

    if (state.map.loaded()) {
      renderLayers();
    } else {
      state.map.once("load", renderLayers);
    }
  } catch (error) {
    showMapError(error.message);
  }
}

function resetMap() {
  state.selectedSiteId = null;
  elements.statusFilter.value = "all";
  elements.searchInput.value = "";
  updateMapFilters();
  state.map?.fitBounds(SABAH_BOUNDS, { padding: 34, duration: 700 });
}

elements.statusFilter.addEventListener("change", updateMapFilters);
elements.searchInput.addEventListener("input", updateMapFilters);
elements.resetMapButton.addEventListener("click", resetMap);
elements.syncSheetButton.addEventListener("click", () => syncGoogleSheet());
document.addEventListener("change", (event) => {
  const target = event.target;

  if (!(target instanceof HTMLSelectElement) || !target.matches("[data-status-select]")) {
    return;
  }

  saveSiteStatus(target.dataset.siteId, target.value, target);
});

if (GOOGLE_SHEET_SYNC_SECONDS > 0) {
  window.setInterval(() => {
    syncGoogleSheet({ silent: true });
  }, GOOGLE_SHEET_SYNC_SECONDS * 1000);
}

initializeMap(CONFIG_TOKEN);

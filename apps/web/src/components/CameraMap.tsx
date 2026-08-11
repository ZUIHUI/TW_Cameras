import {
  MarkerClusterer,
  SuperClusterViewportAlgorithm,
  type Marker
} from "@googlemaps/markerclusterer";
import { useEffect, useRef, useState } from "react";
import {
  cameraMarkerKey,
  planCameraMarkerSync,
  type CameraMarkerDescriptor
} from "../cameraMarkerSync";
import { GOOGLE_MAPS_API_KEY, loadGoogleMaps } from "../googleMaps";
import { isFiniteNumber, normalizeHeading } from "../locationHeading";
import {
  cameraMapRenderingMode,
  createInteractionVisibilityRecovery,
  type InteractionVisibilityRecovery
} from "../mapInteractionRecovery";
import { isMapOverlayProjectionReady, projectOverlayPosition } from "../mapOverlayProjection";
import { decodePolyline, offsetCoordinate } from "../navigationEngine";
import {
  RADAR_OVERLAY_SUPPRESSION_MAX_MS,
  radarImageEndpointUrl
} from "../radarOverlayRendering";
import type { TimeTheme } from "../timeTheme";
import type { Camera, RadarOverlayResponse, RouteMode, RouteOption, SearchPlace, UserLocation } from "../types";

const TAIWAN_CENTER = { lat: 23.75, lng: 121 };
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

const markerColors: Record<Camera["category"], string> = {
  freeway: "#0e6b52",
  highway: "#2b6fb0",
  city: "#b25d17",
  scenic: "#0f9f9a"
};

interface CameraMapProps {
  cameras: Camera[];
  selectedCamera?: Camera;
  radarOverlay?: RadarOverlayResponse;
  radarOpacity?: number;
  searchPlace?: SearchPlace;
  userLocation?: UserLocation;
  userLocationFocusRequest?: number;
  followUserLocation?: boolean;
  navigationRoutes?: RouteOption[];
  selectedNavigationRouteId?: string;
  navigationPreviewActive?: boolean;
  navigationActive?: boolean;
  navigationOverview?: boolean;
  navigationHeading?: number;
  navigationMode?: RouteMode;
  theme: TimeTheme;
  focusCameras?: Camera[];
  onSelectCamera: (camera: Camera) => void;
  onSelectNavigationRoute?: (routeId: string) => void;
  onUserMapGesture?: () => void;
  onViewportTargetChange?: (target: { lat: number; lon: number; title: string }) => void;
}

interface MarkerEntry {
  category: Camera["category"];
  marker: google.maps.Marker;
  selected: boolean;
  title: string;
}

type MarkerData = { item: Camera };

interface MapCameraState {
  center: google.maps.LatLngLiteral;
  heading: number;
  zoom: number;
}

class CameraMarkerClusterer extends MarkerClusterer {
  override render() {
    if (!isMapOverlayProjectionReady(this.getProjection())) return;
    super.render();
  }

  setRenderedMarkersVisible(visible: boolean) {
    this.clusters.forEach(({ marker }) => {
      if (marker && isLegacyMarker(marker)) {
        marker.setVisible(visible);
      }
    });
  }
}

function isLegacyMarker(marker: Marker): marker is google.maps.Marker {
  return typeof (marker as google.maps.Marker).setVisible === "function";
}

export function CameraMap({
  cameras,
  selectedCamera,
  radarOverlay,
  radarOpacity = 0.68,
  searchPlace,
  userLocation,
  userLocationFocusRequest,
  followUserLocation = false,
  navigationRoutes = [],
  selectedNavigationRouteId,
  navigationPreviewActive = false,
  navigationActive = false,
  navigationOverview = false,
  navigationHeading = 0,
  navigationMode = "two-wheeler",
  theme,
  focusCameras,
  onSelectCamera,
  onSelectNavigationRoute,
  onUserMapGesture,
  onViewportTargetChange
}: CameraMapProps) {
  const mapElementRef = useRef<HTMLDivElement>(null);
  const clustererRef = useRef<CameraMarkerClusterer | undefined>(undefined);
  const markerCacheRef = useRef<Map<string, MarkerEntry>>(new Map());
  const markerDataRef = useRef<Map<string, MarkerData>>(new Map());
  const markerDescriptorRef = useRef<Map<string, CameraMarkerDescriptor>>(new Map());
  const indexedMarkerKeysRef = useRef<Set<string>>(new Set());
  const markerVisibilityRecoveryRef = useRef<InteractionVisibilityRecovery | undefined>(undefined);
  const selectedMarkerKeyRef = useRef("");
  const accuracyCircleRef = useRef<google.maps.Circle | undefined>(undefined);
  const userLocationOverlayRef = useRef<UserLocationOverlay | undefined>(undefined);
  const radarOverlayRef = useRef<google.maps.GroundOverlay | undefined>(undefined);
  const radarVisibilityRecoveryRef = useRef<InteractionVisibilityRecovery | undefined>(undefined);
  const searchMarkerRef = useRef<google.maps.Marker | undefined>(undefined);
  const navigationPolylineRefs = useRef<google.maps.Polyline[]>([]);
  const navigationEndpointMarkerRefs = useRef<google.maps.Marker[]>([]);
  const mapCameraStateRef = useRef<MapCameraState | undefined>(undefined);
  const onSelectCameraRef = useRef(onSelectCamera);
  const onSelectNavigationRouteRef = useRef(onSelectNavigationRoute);
  const onUserMapGestureRef = useRef(onUserMapGesture);
  const onViewportTargetChangeRef = useRef(onViewportTargetChange);
  const lastUserLocationFocusRequestRef = useRef(userLocationFocusRequest);
  const [map, setMap] = useState<google.maps.Map | undefined>();
  const [mapHeading, setMapHeading] = useState(0);
  const [loadError, setLoadError] = useState("");

  onSelectCameraRef.current = onSelectCamera;
  onSelectNavigationRouteRef.current = onSelectNavigationRoute;
  onUserMapGestureRef.current = onUserMapGesture;
  onViewportTargetChangeRef.current = onViewportTargetChange;
  const followedHeading = navigationActive ? normalizeHeading(navigationHeading) : 0;

  function ensureMarker({
    category,
    key,
    item,
    selected,
    title
  }: {
    category: Camera["category"];
    key: string;
    item: { lat: number; lon: number };
    selected: boolean;
    title: string;
  }): MarkerEntry {
    const cached = markerCacheRef.current.get(key);
    if (cached) {
      if (cached.category !== category || cached.selected !== selected) {
        cached.marker.setIcon(markerIcon(markerColors[category], selected));
        cached.marker.setZIndex(selected ? google.maps.Marker.MAX_ZINDEX + 1 : undefined);
        cached.category = category;
        cached.selected = selected;
      }
      if (cached.title !== title) {
        cached.marker.setTitle(title);
        cached.title = title;
      }
      return cached;
    }

    const marker = new google.maps.Marker({
      icon: markerIcon(markerColors[category], selected),
      optimized: true,
      position: { lat: item.lat, lng: item.lon },
      title,
      zIndex: selected ? google.maps.Marker.MAX_ZINDEX + 1 : undefined
    });

    marker.addListener("click", () => {
      const markerData = markerDataRef.current.get(key);
      if (!markerData) return;

      onSelectCameraRef.current(markerData.item);
    });

    const entry = { category, marker, selected, title };
    markerCacheRef.current.set(key, entry);
    return entry;
  }

  function setMarkerSelected(key: string, selected: boolean) {
    const entry = markerCacheRef.current.get(key);
    if (!entry || entry.selected === selected) return;

    entry.selected = selected;
    entry.marker.setIcon(markerIcon(markerColors[entry.category], selected));
    entry.marker.setZIndex(selected ? google.maps.Marker.MAX_ZINDEX + 1 : undefined);
  }

  useEffect(() => {
    if (!GOOGLE_MAPS_API_KEY) {
      return;
    }

    let cancelled = false;
    let nextMap: google.maps.Map | undefined;
    setLoadError("");
    loadGoogleMaps()
      .then(async ({ Map, RenderingType }) => {
        const { ColorScheme } = await google.maps.importLibrary("core");
        if (cancelled || !mapElementRef.current) return;

        const initialCamera = mapCameraStateRef.current;
        const renderingMode = cameraMapRenderingMode(navigationActive);
        nextMap = new Map(mapElementRef.current, {
          backgroundColor: mapBackgroundColor(theme),
          cameraControl: false,
          center: initialCamera?.center ?? TAIWAN_CENTER,
          clickableIcons: false,
          colorScheme: theme === "night" ? ColorScheme.DARK : ColorScheme.LIGHT,
          disableDefaultUI: true,
          fullscreenControl: false,
          gestureHandling: "greedy",
          heading: navigationActive ? (initialCamera?.heading ?? 0) : 0,
          headingInteractionEnabled: false,
          isFractionalZoomEnabled: navigationActive,
          keyboardShortcuts: false,
          mapTypeControl: false,
          maxZoom: 18,
          minZoom: 6,
          renderingType:
            renderingMode === "vector" ? RenderingType.VECTOR : RenderingType.RASTER,
          rotateControl: false,
          streetViewControl: false,
          tilt: 0,
          tiltInteractionEnabled: false,
          zoom: initialCamera?.zoom ?? 7,
          zoomControl: false
        });

        setMap(nextMap);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      cancelled = true;
      if (nextMap) {
        const center = nextMap.getCenter();
        mapCameraStateRef.current = center
          ? {
              center: center.toJSON(),
              heading: normalizeHeading(nextMap.getHeading() || 0),
              zoom: nextMap.getZoom() || 7
            }
          : mapCameraStateRef.current;
        google.maps.event.clearInstanceListeners(nextMap);
      }
      setMap((current) => (current === nextMap ? undefined : current));
    };
  }, [navigationActive, theme]);

  useEffect(() => {
    if (!map) return;

    const clusterer = new CameraMarkerClusterer({
      map,
      markers: [],
      algorithm: new SuperClusterViewportAlgorithm({
        maxZoom: 17,
        radius: 84,
        viewportPadding: 120
      }),
      renderer: {
        render: ({ count, position }) =>
          new google.maps.Marker({
            icon: {
              fillColor: "#183c35",
              fillOpacity: 0.92,
              path: google.maps.SymbolPath.CIRCLE,
              scale: Math.min(24, 12 + String(count).length * 3),
              strokeColor: "#ffffff",
              strokeWeight: 2
            },
            label: {
              color: "#ffffff",
              fontSize: "12px",
              fontWeight: "700",
              text: String(count)
            },
            position,
            zIndex: google.maps.Marker.MAX_ZINDEX + count
          })
      }
    });
    clustererRef.current = clusterer;
    markerVisibilityRecoveryRef.current = createInteractionVisibilityRecovery((visible) => {
      clusterer.setRenderedMarkersVisible(visible);
    });

    return () => {
      markerVisibilityRecoveryRef.current?.dispose();
      markerVisibilityRecoveryRef.current = undefined;
      clusterer.setMap(null);
      clusterer.clearMarkers(true);
      markerCacheRef.current.forEach(({ marker }) => marker.setMap(null));
      markerCacheRef.current.clear();
      markerDataRef.current.clear();
      markerDescriptorRef.current.clear();
      indexedMarkerKeysRef.current.clear();
      clustererRef.current = undefined;
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;

    const syncHeading = () => {
      const nextHeading = normalizeHeading(map.getHeading() || 0);
      setMapHeading((current) => (current === nextHeading ? current : nextHeading));
    };

    const listener = map.addListener("heading_changed", syncHeading);
    syncHeading();

    return () => {
      listener.remove();
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;

    const syncViewportTarget = () => {
      markerVisibilityRecoveryRef.current?.restore();
      radarVisibilityRecoveryRef.current?.restore();

      const nextBounds = map.getBounds();
      const nextCenter = map.getCenter();
      if (!nextBounds || !nextCenter) return;

      mapCameraStateRef.current = {
        center: nextCenter.toJSON(),
        heading: normalizeHeading(map.getHeading() || 0),
        zoom: map.getZoom() || 7
      };
      onViewportTargetChangeRef.current?.({
        lat: nextCenter.lat(),
        lon: nextCenter.lng(),
        title: "目前地圖位置"
      });
    };

    const listener = map.addListener("idle", syncViewportTarget);
    syncViewportTarget();

    return () => {
      listener.remove();
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;

    const suppressMapLayers = () => {
      markerVisibilityRecoveryRef.current?.suppress();
      radarVisibilityRecoveryRef.current?.suppress();
    };
    const dragListener = map.addListener("dragstart", () => {
      suppressMapLayers();
      onUserMapGestureRef.current?.();
    });
    const zoomListener = map.addListener("zoom_changed", suppressMapLayers);
    const dragEndListener = map.addListener("dragend", () => {
      markerVisibilityRecoveryRef.current?.restore();
      radarVisibilityRecoveryRef.current?.restore();
    });
    const tilesLoadedListener = map.addListener("tilesloaded", () => {
      markerVisibilityRecoveryRef.current?.restore();
    });

    return () => {
      dragListener.remove();
      zoomListener.remove();
      dragEndListener.remove();
      tilesLoadedListener.remove();
    };
  }, [map]);

  useEffect(() => {
    const clusterer = clustererRef.current;
    if (!map || !clusterer) return;

    const plan = planCameraMarkerSync(cameras, markerDescriptorRef.current);
    const markersToAdd: google.maps.Marker[] = [];
    const markersToRemove: google.maps.Marker[] = [];

    cameras.forEach((camera) => {
      const key = cameraMarkerKey(camera.id);
      markerDataRef.current.set(key, { item: camera });
    });

    plan.removedKeys.forEach((key) => {
      markerDataRef.current.delete(key);
    });

    [...plan.removedKeys, ...plan.replaced.map(({ key }) => key)].forEach((key) => {
      const entry = markerCacheRef.current.get(key);
      if (!entry) return;

      if (indexedMarkerKeysRef.current.delete(key)) {
        markersToRemove.push(entry.marker);
      }
      entry.marker.setMap(null);
      markerCacheRef.current.delete(key);
    });

    [...plan.added, ...plan.replaced].forEach((descriptor) => {
      const entry = ensureMarker({
        category: descriptor.category,
        key: descriptor.key,
        item: descriptor,
        selected: descriptor.key === selectedMarkerKeyRef.current,
        title: descriptor.title
      });
      if (!indexedMarkerKeysRef.current.has(descriptor.key)) {
        markersToAdd.push(entry.marker);
        indexedMarkerKeysRef.current.add(descriptor.key);
      }
    });

    plan.updated.forEach((descriptor) => {
      ensureMarker({
        category: descriptor.category,
        key: descriptor.key,
        item: descriptor,
        selected: descriptor.key === selectedMarkerKeyRef.current,
        title: descriptor.title
      });
    });

    if (markersToRemove.length) {
      clusterer.removeMarkers(markersToRemove, true);
    }
    if (markersToAdd.length) {
      clusterer.addMarkers(markersToAdd, true);
    }
    if (markersToRemove.length || markersToAdd.length) {
      clusterer.render();
    }
    if (markerVisibilityRecoveryRef.current?.isSuppressed()) {
      clusterer.setRenderedMarkersVisible(false);
    }

    markerDescriptorRef.current = plan.next;
  }, [cameras, map]);

  useEffect(() => {
    if (!map) return;

    const previousKey = selectedMarkerKeyRef.current;
    const nextKey = selectedCamera ? cameraMarkerKey(selectedCamera.id) : "";
    if (previousKey === nextKey) return;

    selectedMarkerKeyRef.current = nextKey;
    if (previousKey) {
      setMarkerSelected(previousKey, false);
    }
    if (nextKey) {
      setMarkerSelected(nextKey, true);
    }
  }, [map, selectedCamera?.id]);

  useEffect(() => {
    if (!map) return;

    radarOverlayRef.current?.setMap(null);
    radarOverlayRef.current = undefined;
    if (!radarOverlay) {
      return;
    }

    const overlay = new google.maps.GroundOverlay(
      radarImageEndpointUrl(API_BASE_URL, radarOverlay.dateTime),
      {
        east: radarOverlay.bounds.east,
        north: radarOverlay.bounds.north,
        south: radarOverlay.bounds.south,
        west: radarOverlay.bounds.west
      },
      {
        clickable: false,
        opacity: radarOpacity
      }
    );
    const visibilityRecovery = createInteractionVisibilityRecovery(
      (visible) => {
        overlay.setMap(visible ? map : null);
      },
      { maxSuppressionMs: RADAR_OVERLAY_SUPPRESSION_MAX_MS }
    );
    radarOverlayRef.current = overlay;
    radarVisibilityRecoveryRef.current = visibilityRecovery;
    overlay.setMap(map);

    return () => {
      visibilityRecovery.dispose(false);
      overlay.setMap(null);
      if (radarOverlayRef.current === overlay) {
        radarOverlayRef.current = undefined;
      }
      if (radarVisibilityRecoveryRef.current === visibilityRecovery) {
        radarVisibilityRecoveryRef.current = undefined;
      }
    };
  }, [map, radarOverlay?.bounds.east, radarOverlay?.bounds.north, radarOverlay?.bounds.south, radarOverlay?.bounds.west, radarOverlay?.dateTime]);

  useEffect(() => {
    radarOverlayRef.current?.setOpacity(radarOpacity);
  }, [radarOpacity]);

  useEffect(() => {
    if (!map) return;

    accuracyCircleRef.current = new google.maps.Circle({
      clickable: false,
      fillColor: "#60a5fa",
      fillOpacity: 0.14,
      strokeColor: "#2563eb",
      strokeOpacity: 0.42,
      strokeWeight: 1,
      zIndex: 2
    });
    userLocationOverlayRef.current = createUserLocationOverlay(map);

    return () => {
      accuracyCircleRef.current?.setMap(null);
      userLocationOverlayRef.current?.setMap(null);
      accuracyCircleRef.current = undefined;
      userLocationOverlayRef.current = undefined;
    };
  }, [map]);

  useEffect(() => {
    if (
      !map ||
      !accuracyCircleRef.current ||
      !userLocationOverlayRef.current
    ) {
      return;
    }

    if (!userLocation) {
      accuracyCircleRef.current.setMap(null);
      userLocationOverlayRef.current.setVisible(false);
      return;
    }

    const position = toLatLng(userLocation);
    accuracyCircleRef.current.setOptions({
      center: position,
      map,
      radius: Math.max(1, userLocation.accuracy)
    });
    userLocationOverlayRef.current.setPosition(position);
    userLocationOverlayRef.current.setVisible(true);

    if (isFiniteNumber(userLocation.heading)) {
      userLocationOverlayRef.current.setHeading(normalizeHeading(userLocation.heading - mapHeading));
      userLocationOverlayRef.current.setHeadingVisible(!navigationActive);
    } else {
      userLocationOverlayRef.current.setHeadingVisible(false);
    }
  }, [
    map,
    mapHeading,
    navigationActive,
    userLocation?.accuracy,
    userLocation?.heading,
    userLocation?.lat,
    userLocation?.lon
  ]);

  useEffect(() => {
    if (!map) return;

    searchMarkerRef.current?.setMap(null);
    if (!searchPlace) {
      return;
    }

    searchMarkerRef.current = new google.maps.Marker({
      icon: {
        fillColor: "#dc2626",
        fillOpacity: 1,
        path: google.maps.SymbolPath.CIRCLE,
        scale: 9,
        strokeColor: "#ffffff",
        strokeWeight: 3
      },
      label: {
        color: "#ffffff",
        fontSize: "11px",
        fontWeight: "800",
        text: "P"
      },
      map,
      position: { lat: searchPlace.lat, lng: searchPlace.lon },
      title: searchPlace.title,
      zIndex: google.maps.Marker.MAX_ZINDEX + 10
    });

    return () => {
      searchMarkerRef.current?.setMap(null);
    };
  }, [map, searchPlace]);

  useEffect(() => {
    if (!map) return;

    navigationPolylineRefs.current.forEach((polyline) => polyline.setMap(null));
    navigationEndpointMarkerRefs.current.forEach((marker) => marker.setMap(null));
    navigationPolylineRefs.current = [];
    navigationEndpointMarkerRefs.current = [];

    if (!navigationRoutes.length) {
      return;
    }

    const selectedRoute = navigationRoutes.find((route) => route.id === selectedNavigationRouteId) || navigationRoutes[0];
    const orderedRoutes = [
      ...navigationRoutes.filter((route) => route.id !== selectedRoute.id),
      selectedRoute
    ];

    orderedRoutes.forEach((route) => {
      let path: google.maps.LatLngLiteral[];
      try {
        path = decodePolyline(route.polyline).map((coordinate) => ({
          lat: coordinate.lat,
          lng: coordinate.lon
        }));
      } catch {
        return;
      }

      const selected = route.id === selectedRoute.id;
      const polyline = new google.maps.Polyline({
        clickable: true,
        map,
        path,
        strokeColor: selected ? "#1a73e8" : "#78909c",
        strokeOpacity: selected ? 0.96 : 0.7,
        strokeWeight: selected ? 7 : 5,
        zIndex: selected ? 12 : 8
      });
      polyline.addListener("click", () => onSelectNavigationRouteRef.current?.(route.id));
      navigationPolylineRefs.current.push(polyline);
    });

    const firstLeg = selectedRoute.legs[0];
    const lastLeg = selectedRoute.legs[selectedRoute.legs.length - 1];
    if (firstLeg && lastLeg) {
      navigationEndpointMarkerRefs.current = [
        new google.maps.Marker({
          map,
          position: toLatLng(firstLeg.start),
          icon: navigationEndpointIcon("#ffffff", "#1a73e8", 6),
          title: "路線起點",
          zIndex: google.maps.Marker.MAX_ZINDEX + 30
        }),
        new google.maps.Marker({
          map,
          position: toLatLng(lastLeg.end),
          icon: navigationEndpointIcon("#1a73e8", "#ffffff", 8),
          title: "目的地",
          zIndex: google.maps.Marker.MAX_ZINDEX + 31
        })
      ];
    }

    if (navigationPreviewActive || navigationOverview) {
      map.moveCamera({ heading: 0, tilt: 0 });
      map.fitBounds(
        {
          south: selectedRoute.viewport.south,
          west: selectedRoute.viewport.west,
          north: selectedRoute.viewport.north,
          east: selectedRoute.viewport.east
        },
        72
      );
    }

    return () => {
      navigationPolylineRefs.current.forEach((polyline) => polyline.setMap(null));
      navigationEndpointMarkerRefs.current.forEach((marker) => marker.setMap(null));
      navigationPolylineRefs.current = [];
      navigationEndpointMarkerRefs.current = [];
    };
  }, [map, navigationOverview, navigationPreviewActive, navigationRoutes, selectedNavigationRouteId]);

  useEffect(() => {
    if (!map) return;

    if (!userLocation) {
      return;
    }

    if (lastUserLocationFocusRequestRef.current === userLocationFocusRequest) {
      return;
    }
    lastUserLocationFocusRequestRef.current = userLocationFocusRequest;

    const center = toLatLng(userLocation);
    map.moveCamera({
      center,
      heading: followedHeading,
      tilt: 0,
      zoom: Math.max(map.getZoom() || 15, 15)
    });
  }, [
    followedHeading,
    map,
    userLocation?.lat,
    userLocation?.lon,
    userLocationFocusRequest
  ]);

  useEffect(() => {
    if (!map || !followUserLocation || !userLocation) return;

    map.moveCamera({
      center: toLatLng(userLocation),
      heading: followedHeading,
      tilt: 0,
      zoom: Math.max(map.getZoom() || 15, 15)
    });
  }, [
    followedHeading,
    followUserLocation,
    map,
    userLocation?.lat,
    userLocation?.lon
  ]);

  useEffect(() => {
    if (!map || !navigationActive || navigationOverview || !userLocation) return;

    const lookAheadMeters =
      navigationMode === "two-wheeler"
        ? 110
        : navigationMode === "bicycle"
          ? 55
          : navigationMode === "walk"
            ? 32
            : 50;
    const center = offsetCoordinate(userLocation, followedHeading, lookAheadMeters);
    map.moveCamera({
      center: toLatLng(center),
      heading: followedHeading,
      tilt: navigationMode === "transit" ? 0 : 45,
      zoom:
        navigationMode === "two-wheeler"
          ? 17.5
          : navigationMode === "bicycle"
            ? 18
            : navigationMode === "walk"
              ? 19
              : 17
    });
  }, [
    followedHeading,
    map,
    navigationActive,
    navigationMode,
    navigationOverview,
    userLocation?.lat,
    userLocation?.lon
  ]);

  useEffect(() => {
    if (!map || navigationActive) return;
    map.moveCamera({ heading: 0, tilt: 0 });
  }, [map, navigationActive]);

  useEffect(() => {
    if (!map) return;

    const target = selectedCamera;
    if (target) {
      map.panTo({ lat: target.lat, lng: target.lon });
      map.setZoom(Math.max(map.getZoom() || 12, 14));
      return;
    }

    if (searchPlace) {
      map.panTo({ lat: searchPlace.lat, lng: searchPlace.lon });
      map.setZoom(Math.max(map.getZoom() || 12, 15));
      return;
    }

    if (focusCameras?.length) {
      if (focusCameras.length === 1) {
        map.panTo({ lat: focusCameras[0].lat, lng: focusCameras[0].lon });
        map.setZoom(Math.max(map.getZoom() || 12, 14));
        return;
      }

      const bounds = new google.maps.LatLngBounds();
      focusCameras.forEach((camera) => bounds.extend({ lat: camera.lat, lng: camera.lon }));
      map.fitBounds(bounds, 68);
    }
  }, [focusCameras, map, searchPlace, selectedCamera]);

  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div className="map-canvas map-empty-state">
        <strong>尚未設定 Google Maps API key</strong>
        <span>請在 .env.local 和 Vercel Environment Variables 設定 VITE_GOOGLE_MAPS_API_KEY。</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="map-canvas map-empty-state">
        <strong>Google Maps 暫時無法載入</strong>
        <span>{loadError}</span>
      </div>
    );
  }

  return <div ref={mapElementRef} className="map-canvas" aria-label="Google Maps 即時影像地圖" />;
}

function toLatLng(location: { lat: number; lon: number }): google.maps.LatLngLiteral {
  return { lat: location.lat, lng: location.lon };
}

interface UserLocationOverlay extends google.maps.OverlayView {
  setHeading(heading: number): void;
  setHeadingVisible(visible: boolean): void;
  setPosition(position: google.maps.LatLngLiteral): void;
  setVisible(visible: boolean): void;
}

function createUserLocationOverlay(map: google.maps.Map): UserLocationOverlay {
  class UserLocationOverlayImpl extends google.maps.OverlayView {
    private beam?: HTMLDivElement;
    private element?: HTMLDivElement;
    private heading = 0;
    private headingVisible = false;
    private position?: google.maps.LatLngLiteral;
    private visible = false;

    onAdd() {
      const element = document.createElement("div");
      const beam = document.createElement("div");
      const dot = document.createElement("div");
      const core = document.createElement("div");
      element.className = "user-location-overlay";
      element.setAttribute("aria-hidden", "true");
      beam.className = "user-heading-beam";
      dot.className = "user-location-dot";
      core.className = "user-location-dot-core";
      dot.appendChild(core);
      element.append(beam, dot);
      this.beam = beam;
      this.element = element;
      this.getPanes()?.overlayLayer.appendChild(element);
    }

    draw() {
      if (!this.element || !this.position) return;
      const point = projectOverlayPosition(
        this.getProjection() || undefined,
        new google.maps.LatLng(this.position)
      );
      if (!point) return;
      this.element.style.left = `${point.x}px`;
      this.element.style.top = `${point.y}px`;
      this.element.style.display = this.visible ? "block" : "none";
      if (this.beam) {
        this.beam.style.display = this.headingVisible ? "block" : "none";
        this.beam.style.transform = `rotate(${this.heading}deg)`;
      }
    }

    onRemove() {
      this.element?.remove();
      this.beam = undefined;
      this.element = undefined;
    }

    setHeading(heading: number) {
      this.heading = heading;
      this.draw();
    }

    setHeadingVisible(visible: boolean) {
      this.headingVisible = visible;
      this.draw();
    }

    setPosition(position: google.maps.LatLngLiteral) {
      this.position = position;
      this.draw();
    }

    setVisible(visible: boolean) {
      this.visible = visible;
      this.draw();
    }
  }

  const overlay = new UserLocationOverlayImpl();
  overlay.setMap(map);
  return overlay;
}

function navigationEndpointIcon(fillColor: string, strokeColor: string, scale: number): google.maps.Symbol {
  return {
    fillColor,
    fillOpacity: 1,
    path: google.maps.SymbolPath.CIRCLE,
    scale,
    strokeColor,
    strokeOpacity: 1,
    strokeWeight: 3
  };
}

function markerIcon(color: string, selected: boolean): google.maps.Symbol {
  return {
    fillColor: color,
    fillOpacity: 1,
    path: google.maps.SymbolPath.CIRCLE,
    scale: selected ? 10 : 7,
    strokeColor: "#ffffff",
    strokeWeight: selected ? 4 : 3
  };
}

function mapBackgroundColor(theme: TimeTheme) {
  return theme === "night" ? "#111827" : "#e5f1f0";
}

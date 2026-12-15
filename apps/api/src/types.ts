export type CameraCategory = "freeway" | "highway" | "city" | "scenic";

export type StreamType = "hls" | "mjpeg" | "snapshot" | "webpage" | "unknown";

export type CameraPlaybackKind = StreamType | "video";

export interface CameraPlayback {
  kind: CameraPlaybackKind;
  contentType: string;
  resolvedBy: "catalog" | "probe";
  reachable: boolean;
}

export type CameraStatus = "online" | "offline" | "unknown";

export type SourceHealthStatus = "ok" | "partial" | "unavailable";

export interface Camera {
  id: string;
  source: string;
  sourceCameraId: string;
  title: string;
  category: CameraCategory;
  county: string;
  town: string;
  roadName: string;
  lat: number;
  lon: number;
  streamUrl: string;
  streamType: StreamType;
  sourcePageUrl: string;
  attribution: string;
  status: CameraStatus;
  updatedAt: string;
}

export interface VehicleDetector {
  id: string;
  source: string;
  vdId: string;
  title: string;
  roadName: string;
  roadSection: {
    start: string;
    end: string;
  };
  lat: number;
  lon: number;
  biDirectional: number;
  detectionLinks: Array<{
    linkId: string;
    bearing: string;
    roadDirection: string;
    laneNum: number;
    actualLaneNum: number;
  }>;
  attribution: string;
  updatedAt: string;
}

export interface SourceError {
  source: string;
  endpoint: string;
  message: string;
}

export interface CameraCatalogSummary {
  cameras: {
    total: number;
    byCategory: Record<CameraCategory, number>;
    byStreamType: Record<StreamType, number>;
    byCounty: Record<string, number>;
  };
  vehicleDetectors: {
    total: number;
  };
  sourceHealth: {
    status: SourceHealthStatus;
    errorCount: number;
  };
}

export interface CameraCatalog {
  cameras: Camera[];
  vehicleDetectors: VehicleDetector[];
  sourceErrors: SourceError[];
  summary: CameraCatalogSummary;
  updatedAt: string;
}

export interface WeatherSummary {
  county: string;
  description: string;
  minTemperature?: number;
  maxTemperature?: number;
  rainProbability?: number;
  comfort?: string;
  updatedAt?: string;
}

export interface AqiSummary {
  county: string;
  averageAqi?: number;
  maxAqi?: number;
  status?: string;
  dominantPollutant?: string;
  stationCount: number;
  updatedAt?: string;
}

export interface WaterLevelSummary {
  county: string;
  stationCount: number;
  latestRecordTime?: string;
  note: string;
}

export interface EnvironmentSummary {
  county: string;
  origin?: {
    lat: number;
    lon: number;
  };
  resolvedBy?: "reverse-geocode" | "nearest-county";
  weather?: WeatherSummary;
  aqi?: AqiSummary;
  waterLevel?: WaterLevelSummary;
  sourceErrors: SourceError[];
  updatedAt: string;
}

export interface RadarOverlay {
  datasetId: string;
  title: string;
  imageUrl: string;
  mimeType: string;
  dateTime: string;
  bounds: {
    north: number;
    south: number;
    east: number;
    west: number;
  };
  imageDimension?: {
    width: number;
    height: number;
  };
  updatedAt: string;
}

export interface RainfallStation {
  stationId: string;
  stationName: string;
  county: string;
  town: string;
  lat: number;
  lon: number;
  distanceMeters: number;
  obsTime: string;
  rain10Min?: number;
  rain1Hour?: number;
  rain3Hour?: number;
  rain24Hour?: number;
  updatedAt: string;
}

export interface RainfallSummary {
  origin: {
    lat: number;
    lon: number;
    radiusMeters: number;
  };
  stations: RainfallStation[];
  updatedAt: string;
}

export type TourismItemType = "attraction" | "restaurant" | "activity";

export interface NearbyTourismItem {
  id: string;
  type: TourismItemType;
  title: string;
  description: string;
  address: string;
  phone: string;
  distanceMeters: number;
  lat: number;
  lon: number;
  url: string;
  imageUrl: string;
  updatedAt: string;
}

export interface GoogleRestaurantItem {
  id: string;
  type: "restaurant";
  source: "Google Places";
  title: string;
  address: string;
  distanceMeters: number;
  lat: number;
  lon: number;
  googleMapsUrl: string;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  businessStatus?: string;
}

export interface NearbyTourismSummary {
  origin: {
    lat: number;
    lon: number;
    radiusMeters: number;
  };
  attractions: NearbyTourismItem[];
  restaurants: NearbyTourismItem[];
  activities: NearbyTourismItem[];
  sourceErrors: SourceError[];
  updatedAt: string;
}

export interface SourceInfo {
  id: string;
  name: string;
  url: string;
  licenseUrl: string;
  cadence: string;
  notes: string;
}

export interface PlacePrediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

export interface SearchPlace {
  id: string;
  title: string;
  address: string;
  lat: number;
  lon: number;
}

export type RouteMode = "two-wheeler" | "walk" | "bicycle" | "transit";

export interface RouteCoordinate {
  lat: number;
  lon: number;
}

export interface RouteRequest {
  origin: RouteCoordinate;
  destination: RouteCoordinate;
  mode: RouteMode;
  alternatives: true;
  avoid?: {
    tolls?: boolean;
    highways?: boolean;
    ferries?: boolean;
  };
  transit?: {
    timeMode?: "now" | "depart-at" | "arrive-by";
    dateTime?: string;
    preference?: "default" | "less-walking" | "fewer-transfers";
    modes?: Array<"bus" | "subway" | "train" | "light-rail" | "rail">;
  };
}

export interface RouteViewport {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface RouteStop {
  name: string;
  lat?: number;
  lon?: number;
}

export interface RouteTransitDetails {
  arrivalStop?: RouteStop;
  departureStop?: RouteStop;
  arrivalTime?: string;
  departureTime?: string;
  headsign?: string;
  headwaySeconds?: number;
  stopCount?: number;
  tripShortText?: string;
  line?: {
    name: string;
    shortName?: string;
    color?: string;
    textColor?: string;
    vehicleName?: string;
    vehicleType?: string;
  };
}

export interface RouteStep {
  id: string;
  distanceMeters: number;
  durationSeconds: number;
  polyline: string;
  start: RouteCoordinate;
  end: RouteCoordinate;
  instruction: string;
  maneuver: string;
  travelMode: string;
  transit?: RouteTransitDetails;
}

export interface RouteLeg {
  id: string;
  distanceMeters: number;
  durationSeconds: number;
  start: RouteCoordinate;
  end: RouteCoordinate;
  steps: RouteStep[];
}

export interface RouteOption {
  id: string;
  labels: string[];
  distanceMeters: number;
  durationSeconds: number;
  viewport: RouteViewport;
  polyline: string;
  legs: RouteLeg[];
  warnings: string[];
}

export interface RouteResponse {
  routes: RouteOption[];
}

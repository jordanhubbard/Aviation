"""
Airport Database and Search

Provides airport lookup, search, and geospatial queries for aviation applications.
Extracted from flight-planner for shared use across the monorepo.
"""

import difflib
import json
import math
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from .navigation import haversine_distance as _haversine_distance


_DECIMAL = re.compile(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?")


class Airport(Dict[str, Any]):
    """Airport data structure (dictionary with typed access)."""
    
    @property
    def icao(self) -> str:
        return self.get('icao', '')
    
    @property
    def iata(self) -> str:
        return self.get('iata', '')
    
    @property
    def name(self) -> str:
        return self.get('name', '')
    
    @property
    def city(self) -> str:
        return self.get('city', '')
    
    @property
    def country(self) -> str:
        return self.get('country', '')
    
    @property
    def latitude(self) -> float:
        return self.get('latitude', 0.0)
    
    @property
    def longitude(self) -> float:
        return self.get('longitude', 0.0)
    
    @property
    def elevation(self) -> Optional[float]:
        return self.get('elevation')
    
    @property
    def type(self) -> str:
        return self.get('type', '')
    
    @property
    def distance_nm(self) -> Optional[float]:
        return self.get('distance_nm')


def _resolve_airport_data_path(data_path: Optional[str]) -> Path:
    if data_path:
        return Path(data_path)

    env_path = (
        os.environ.get("AVIATION_AIRPORTS_DATA")
        or os.environ.get("AVIATION_AIRPORTS_DATA_PATH")
        or os.environ.get("AIRPORTS_DATA_PATH")
    )
    if env_path:
        env_candidate = Path(env_path)
        if env_candidate.exists():
            return env_candidate

    bundled_path = Path(__file__).with_name("_airport_data") / "airports_cache.json"
    if bundled_path.is_file():
        return bundled_path

    default_path = Path(__file__).parent.parent.parent / "data" / "airports_cache.json"
    if default_path.exists():
        return default_path

    candidates = [
        Path.cwd() / "data" / "airports_cache.json",
        Path.cwd() / "backend" / "data" / "airports_cache.json",
        Path.cwd().parent / "data" / "airports_cache.json",
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate

    return default_path


class AirportDatabase:
    """Airport database for loading, caching, and searching airports."""
    
    def __init__(self, data_path: Optional[str] = None):
        """
        Initialize airport database.
        
        Args:
            data_path: Path to airports_cache.json file. If None, uses default or fallback locations.
        """
        self.data_path = _resolve_airport_data_path(data_path)
        
        self.airports: List[Dict[str, Any]] = []
        self.loaded = False
    
    def _load_airports(self) -> None:
        """Load airport data from JSON file."""
        if self.loaded:
            return
        
        try:
            with open(self.data_path, 'r', encoding='utf-8') as f:
                raw = json.load(f)
            if not isinstance(raw, list):
                raise ValueError("Airport dataset must contain a list")
            self.airports = [
                airport
                for entry in raw
                if (airport := self.normalize_airport_record(entry)) is not None
            ]
            self.loaded = True
        except Exception as e:
            print(f"Failed to load airport data: {e}")
            self.airports = []
    
    @staticmethod
    def _normalize_airport_code(value: str) -> str:
        """
        Extract leading airport code from user-provided strings.
        
        Accepts inputs like "KPAO - Palo Alto Airport" and returns "KPAO".
        """
        if not value:
            return ""
        
        before_dash = re.split(r"\s*[-–—]\s*", value.strip(), maxsplit=1)[0]
        token = before_dash.strip().split()[0] if before_dash.strip() else ""
        token_u = token.upper()
        
        if re.fullmatch(r"[A-Z0-9]{3,5}", token_u):
            return token_u
        
        return value.strip().upper()
    
    @staticmethod
    def _candidate_codes(code_u: str) -> Set[str]:
        """
        Generate candidate codes for lookup.
        
        Handles K-prefix for US airports (e.g., 7S5 -> K7S5).
        """
        codes = {code_u}
        
        prefixed = code_u.startswith("K")
        local = code_u[1:] if prefixed else code_u
        four_character_local = re.fullmatch(r"[A-Z0-9]{4}", local) and re.search(r"[0-9]", local)
        if len(local) == 3 or four_character_local:
            codes.add(local if prefixed else f"K{local}")
        return codes
    
    @staticmethod
    def _extract_lat_lon(airport: Dict[str, Any]) -> Tuple[Optional[float], Optional[float]]:
        """Extract latitude and longitude from airport data."""
        # Try geometry.coordinates first (GeoJSON format)
        if "geometry" in airport and isinstance(airport["geometry"], dict):
            coords = airport["geometry"].get("coordinates")
            if isinstance(coords, list) and len(coords) == 2:
                lon, lat = coords
                return AirportDatabase._to_float(lat), AirportDatabase._to_float(lon)
        
        # Try direct latitude/longitude fields
        lat_value = (
            airport.get("lat")
            if airport.get("lat") is not None
            else airport.get("latitude")
        )
        lon_value = (
            airport.get("lon")
            if airport.get("lon") is not None
            else airport.get("longitude")
        )
        return (
            AirportDatabase._to_float(lat_value),
            AirportDatabase._to_float(lon_value),
        )
    
    @staticmethod
    def _to_float(value: Any) -> Optional[float]:
        """Convert a finite number or complete decimal string."""
        if isinstance(value, str):
            value = value.strip()
            if _DECIMAL.fullmatch(value) is None:
                return None
        elif isinstance(value, bool) or not isinstance(value, (int, float)):
            return None
        try:
            number = float(value)
        except (OverflowError, ValueError):
            return None
        return number if math.isfinite(number) else None

    @staticmethod
    def normalize_airport_record(airport: Dict[str, Any]) -> Optional[Airport]:
        """Normalize one provider record, omitting invalid identity/coordinates."""
        if not isinstance(airport, dict):
            return None

        lat, lon = AirportDatabase._extract_lat_lon(airport)
        icao = str(airport.get("icao") or airport.get("icaoCode") or "").strip().upper()
        if (
            not icao
            or lat is None
            or lon is None
            or not -90 <= lat <= 90
            or not -180 <= lon <= 180
        ):
            return None

        elevation = AirportDatabase._to_float(airport.get("elevation"))
        return Airport(
            {
                "icao": icao,
                "iata": str(
                    airport.get("iata") or airport.get("iataCode") or ""
                ).strip().upper(),
                "name": str(airport.get("name") or ""),
                "city": str(airport.get("city") or ""),
                "country": str(airport.get("country") or ""),
                "region": str(airport.get("region") or ""),
                "latitude": float(lat),
                "longitude": float(lon),
                "elevation": elevation,
                "type": str(airport.get("type") or ""),
            }
        )
    
    @staticmethod
    def _haversine_nm(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Calculate haversine distance in nautical miles."""
        return float(_haversine_distance(lat1, lon1, lat2, lon2, "NM"))
    
    def get_airport_coordinates(self, code: str) -> Optional[Airport]:
        """
        Get airport coordinates by ICAO or IATA code.
        
        Args:
            code: ICAO or IATA airport code
            
        Returns:
            Airport data or None if not found
        """
        self._load_airports()
        
        code_u = self._normalize_airport_code(code)
        if not code_u:
            return None
        candidates = self._candidate_codes(code_u)
        
        # Resolve exact identities before any US-prefix fallback, independent of row order.
        for candidate in [code_u, *sorted(candidates - {code_u})]:
            for airport in self.airports:
                icao_code = (airport.get("icao") or airport.get("icaoCode") or "").upper()
                iata_code = (airport.get("iata") or airport.get("iataCode") or "").upper()
            
                if candidate not in {icao_code, iata_code}:
                    continue
            
                lat, lon = self._extract_lat_lon(airport)
                if lat is None or lon is None:
                    continue
            
                result = Airport({
                    "icao": icao_code,
                    "iata": iata_code,
                    "name": airport.get("name"),
                    "city": airport.get("city") or "",
                    "country": airport.get("country") or "",
                    "latitude": float(lat),
                    "longitude": float(lon),
                    "elevation": airport.get("elevation"),
                    "type": airport.get("type") or "",
                })
                if region := airport.get("region"):
                    result["region"] = region
                return result
        
        return None
    
    def search_airports(
        self,
        *,
        query: Optional[str] = None,
        limit: int = 20,
        latitude: Optional[float] = None,
        longitude: Optional[float] = None,
        radius_nm: Optional[float] = None,
    ) -> List[Airport]:
        """
        Search airports by query string and/or proximity.
        
        Args:
            query: Search query (airport code, name, city, country)
            limit: Maximum number of results to return
            latitude: Latitude for proximity search
            longitude: Longitude for proximity search
            radius_nm: Maximum distance in nautical miles for proximity search
            
        Returns:
            List of matching airports sorted by relevance/distance
        """
        self._load_airports()
        
        q = (query or "").strip().lower()
        has_geo = latitude is not None and longitude is not None
        
        if not q and not has_geo:
            return []
        
        candidates: List[Tuple[float, float, Airport]] = []
        seen: Set[str] = set()
        
        for airport in self.airports:
            icao_code = (airport.get("icao") or airport.get("icaoCode") or "").upper()
            iata_code = (airport.get("iata") or airport.get("iataCode") or "").upper()
            name = str(airport.get("name") or "")
            city = str(airport.get("city") or "")
            country = str(airport.get("country") or "")
            
            lat_v, lon_v = self._extract_lat_lon(airport)
            if lat_v is None or lon_v is None:
                continue
            
            # Calculate distance if geo coordinates provided
            dist_nm: Optional[float] = None
            if has_geo:
                dist_nm = self._haversine_nm(float(latitude), float(longitude), float(lat_v), float(lon_v))
                if radius_nm is not None and dist_nm > float(radius_nm):
                    continue
            
            # Calculate search score if query provided
            score = 0.0
            if q:
                icao_l = icao_code.lower()
                iata_l = iata_code.lower()
                name_l = name.lower()
                city_l = city.lower()
                country_l = country.lower()

                alt_codes: Set[str] = set()
                if len(q) <= 5 and q.isalnum() and icao_code:
                    alt_codes = self._candidate_codes(icao_code)
                alt_codes_l = {c.lower() for c in alt_codes}
                
                # Exact code match
                if q == icao_l or q == iata_l:
                    score = 1.0
                elif q in alt_codes_l:
                    score = 0.975
                # ICAO starts with query
                elif icao_l.startswith(q):
                    score = 0.95
                # IATA starts with query
                elif iata_l.startswith(q):
                    score = 0.9
                # Code contains query
                elif q in icao_l or q in iata_l:
                    score = 0.85
                # Text contains query
                elif q in name_l or q in city_l or q in country_l:
                    score = 0.65
                # Fuzzy match
                else:
                    if " " in q:
                        continue
                    ratio = max(
                        difflib.SequenceMatcher(None, q, name_l).ratio(),
                        difflib.SequenceMatcher(None, q, city_l).ratio(),
                    )
                    if ratio < 0.6:
                        continue  # Skip low-quality matches
                    score = 0.5 + (ratio - 0.6) * 0.5
            
            # Only materialize/dedupe candidates that actually match.
            key = icao_code or iata_code or f"{lat_v},{lon_v}"
            if key in seen:
                continue
            seen.add(key)

            normalized = Airport(
                {
                    "icao": icao_code,
                    "iata": iata_code,
                    "name": airport.get("name") or "",
                    "city": airport.get("city") or "",
                    "country": airport.get("country") or "",
                    "latitude": float(lat_v),
                    "longitude": float(lon_v),
                    "elevation": airport.get("elevation"),
                    "type": airport.get("type") or "",
                }
            )

            if region := airport.get("region"):
                normalized["region"] = region

            # Add distance to result if available
            if dist_nm is not None:
                normalized["distance_nm"] = round(dist_nm, 2)

            candidates.append((score, dist_nm if dist_nm is not None else float("inf"), normalized))
        
        # Sort by score (descending) then distance (ascending)
        if has_geo and not q:
            # Proximity search only: sort by distance
            candidates.sort(key=lambda t: t[1])
        else:
            # Text search or combined: sort by score then distance
            candidates.sort(key=lambda t: (-t[0], t[1]))
        
        return [item[2] for item in candidates[:limit]]
    
    def search(self, query: str, limit: int = 20) -> List[Airport]:
        """
        Simple search by query string (convenience method).
        
        Args:
            query: Search query
            limit: Maximum results
            
        Returns:
            List of matching airports
        """
        return self.search_airports(query=query, limit=limit)
    
    def find_nearby(
        self,
        latitude: float,
        longitude: float,
        radius_nm: float,
        limit: int = 20
    ) -> List[Airport]:
        """
        Find airports near a location.
        
        Args:
            latitude: Latitude
            longitude: Longitude
            radius_nm: Search radius in nautical miles
            limit: Maximum results
            
        Returns:
            List of nearby airports sorted by distance
        """
        return self.search_airports(
            latitude=latitude,
            longitude=longitude,
            radius_nm=radius_nm,
            limit=limit
        )
    
    def get_by_icao(self, icao: str) -> Optional[Airport]:
        """Get airport by ICAO code (convenience method)."""
        return self.get_airport_coordinates(icao)
    
    def get_by_iata(self, iata: str) -> Optional[Airport]:
        """Get airport by IATA code (convenience method)."""
        return self.get_airport_coordinates(iata)


# Singleton instance
_default_database: Optional[AirportDatabase] = None


def get_airport_database(data_path: Optional[str] = None) -> AirportDatabase:
    """Get or create the default airport database instance."""
    global _default_database
    if _default_database is None or data_path:
        _default_database = AirportDatabase(data_path)
    return _default_database


# Convenience functions using singleton
def search_airports(query: str, limit: int = 20) -> List[Airport]:
    """Search airports using the default database."""
    return get_airport_database().search(query, limit)


def search_airports_advanced(
    *,
    query: Optional[str] = None,
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    radius_nm: Optional[float] = None,
    limit: int = 20,
) -> List[Airport]:
    """Search airports using text and/or proximity filters."""
    return get_airport_database().search_airports(
        query=query,
        limit=limit,
        latitude=lat,
        longitude=lon,
        radius_nm=radius_nm,
    )


def get_airport_by_code(code: str) -> Optional[Airport]:
    """Get airport by ICAO or IATA code using the default database."""
    return get_airport_database().get_airport_coordinates(code)


def get_airport(code: str) -> Optional[Airport]:
    """Get airport by ICAO or IATA code, returning None for empty inputs."""
    if not code or not str(code).strip():
        return None
    return get_airport_by_code(code)


def load_airport_cache() -> List[Dict[str, Any]]:
    """Load normalized airport records from the configured shared dataset."""
    database = get_airport_database()
    database._load_airports()
    return list(database.airports)


def haversine_distance(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
) -> float:
    """Calculate haversine distance in nautical miles."""
    return _haversine_distance(lat1, lon1, lat2, lon2, "NM")


def find_nearby_airports(
    latitude: float,
    longitude: float,
    radius_nm: float,
    limit: int = 20
) -> List[Airport]:
    """Find nearby airports using the default database."""
    return get_airport_database().find_nearby(latitude, longitude, radius_nm, limit)

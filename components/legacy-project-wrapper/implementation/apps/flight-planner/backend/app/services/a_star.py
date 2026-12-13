from __future__ import annotations

import heapq
import math
from dataclasses import dataclass
from itertools import product
from typing import Dict, Iterable, List, Sequence, Tuple

from aviation.navigation import EARTH_RADIUS_NM, distance_nm


class AStarError(RuntimeError):
    pass


def haversine_nm(a: Tuple[float, float], b: Tuple[float, float]) -> float:
    (lat1, lon1), (lat2, lon2) = a, b
    return distance_nm(lat1, lon1, lat2, lon2)


@dataclass(frozen=True)
class AirportNode:
    code: str
    lat: float
    lon: float


def _cell_key(node: AirportNode, cell_size: float) -> Tuple[int, int, int]:
    latitude = math.radians(node.lat)
    longitude = math.radians(node.lon)
    horizontal = math.cos(latitude)
    x = horizontal * math.cos(longitude)
    y = horizontal * math.sin(longitude)
    z = math.sin(latitude)
    return (
        math.floor(x / cell_size),
        math.floor(y / cell_size),
        math.floor(z / cell_size),
    )


def find_route(
    *,
    origin: AirportNode,
    destination: AirportNode,
    candidates: Sequence[AirportNode],
    max_leg_distance_nm: float,
    per_leg_penalty_nm: float = 0.0,
    max_expansions: int = 20000,
) -> List[str]:
    if max_leg_distance_nm <= 0:
        raise AStarError("max_leg_distance_nm must be > 0")

    # If the direct leg is feasible, prefer direct.
    if (
        haversine_nm((origin.lat, origin.lon), (destination.lat, destination.lon))
        <= max_leg_distance_nm
    ):
        return [origin.code, destination.code]

    # The resolved endpoints take precedence over cached candidates.
    nodes: List[AirportNode] = [origin]
    seen = {origin.code, destination.code}
    for node in candidates:
        if node.code not in seen:
            nodes.append(node)
            seen.add(node.code)
    nodes.append(destination)
    dest_idx = len(nodes) - 1

    # On the unit sphere a reachable point differs by at most one leg's chord
    # along each axis. Cartesian cells have no seam or polar singularity.
    angle = min(max_leg_distance_nm / EARTH_RADIUS_NM, math.pi)
    chord = 2.0 * math.sin(angle / 2.0)
    cell_size = max(1e-6, chord + 1e-12)
    cells = [_cell_key(node, cell_size) for node in nodes]
    buckets: Dict[Tuple[int, int, int], List[int]] = {}
    for index, cell in enumerate(cells):
        buckets.setdefault(cell, []).append(index)

    def neighbors(i: int) -> Iterable[Tuple[int, float]]:
        node = nodes[i]
        x, y, z = cells[i]
        for dx, dy, dz in product((-1, 0, 1), repeat=3):
            for j in buckets.get((x + dx, y + dy, z + dz), []):
                if j == i:
                    continue
                d = haversine_nm((node.lat, node.lon), (nodes[j].lat, nodes[j].lon))
                if d <= max_leg_distance_nm:
                    yield j, d + per_leg_penalty_nm

    open_heap: List[Tuple[float, int]] = []
    heapq.heappush(open_heap, (0.0, 0))

    came_from: Dict[int, int] = {}
    g_score: Dict[int, float] = {0: 0.0}

    expansions = 0
    while open_heap:
        _, current = heapq.heappop(open_heap)
        expansions += 1
        if expansions > max_expansions:
            raise AStarError("Search exceeded max expansions")

        if current == dest_idx:
            # Reconstruct
            path = [current]
            while current in came_from:
                current = came_from[current]
                path.append(current)
            path.reverse()
            return [nodes[i].code for i in path]

        for nxt, edge_cost in neighbors(current):
            tentative = g_score[current] + edge_cost
            if tentative >= g_score.get(nxt, float("inf")):
                continue
            came_from[nxt] = current
            g_score[nxt] = tentative
            h = haversine_nm(
                (nodes[nxt].lat, nodes[nxt].lon), (nodes[dest_idx].lat, nodes[dest_idx].lon)
            )
            heapq.heappush(open_heap, (tentative + h, nxt))

    raise AStarError("No route found")

"""
Road Graph & Spatial Feature Enrichment Module for Raksh Path
"""
import os
import json
import math
import logging
from pathlib import Path
from typing import Dict, Any, Tuple, List, Optional
import networkx as nx
import numpy as np

from raksh_path.config import DATA_DIR
from raksh_path.regions import region_manager

logger = logging.getLogger("raksh_path.road_graph")
logging.basicConfig(level=logging.INFO)

def haversine_distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371000.0  # Earth radius in meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = math.sin(delta_phi / 2.0) ** 2 + \
        math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return R * c

def compute_dist_to_rivers_m(lat: float, lon: float, rivers_geometry: List[List[Tuple[float, float]]]) -> float:
    min_dist = float("inf")
    for river_coords in rivers_geometry:
        for r_lat, r_lon in river_coords:
            d = haversine_distance_m(lat, lon, r_lat, r_lon)
            if d < min_dist:
                min_dist = d
    return min_dist

def get_prayagraj_river_centerlines() -> List[List[Tuple[float, float]]]:
    # Ganga river flow past Prayagraj towards Sangam and eastwards
    ganga = [
        (25.4950, 81.8300),  # Phaphamau
        (25.4750, 81.8480),  # Beli kachhar
        (25.4600, 81.8680),  # Bagambari / Chhota Baghada
        (25.4380, 81.8810),  # Daraganj Ghat
        (25.4299, 81.8844),  # Triveni Sangam
        (25.4220, 81.9050),  # Jhunsi East
        (25.4150, 81.9250),
    ]
    # Yamuna river flow from SW towards Sangam
    yamuna = [
        (25.4100, 81.8000),  # Kareli bank
        (25.4200, 81.8300),  # Saraswati Ghat / Kydganj
        (25.4240, 81.8550),  # Yamuna Bank
        (25.4280, 81.8750),  # Near Fort
        (25.4299, 81.8844),  # Triveni Sangam
    ]
    return [ganga, yamuna]

def generate_synthetic_prayagraj_network() -> nx.MultiDiGraph:
    """
    Generates a realistic, topologically connected street network for Prayagraj, UP.
    Includes real landmarks, bridges across the Ganga and Yamuna, low-lying riverbank
    corridors, and elevated central city arterials.
    """
    G = nx.MultiDiGraph()
    G.graph["crs"] = "EPSG:4326"
    G.graph["name"] = "Prayagraj Drivable Emergency Network"
    G.graph["graph_source"] = "city_road_network"

    # Define key landmark nodes
    # (id, name, lat, lon, elevation_m, zone_type)
    nodes_data = [
        # Central Elevated Ridge (Civil Lines & Cantonment: ~88 - 95m MSL)
        ("N_CIVIL_1", "Subhash Chauraha (Civil Lines)", 25.4525, 81.8340, 93.5, "ridge"),
        ("N_CIVIL_2", "MG Marg North", 25.4570, 81.8360, 94.0, "ridge"),
        ("N_CIVIL_3", "High Court Junction", 25.4490, 81.8260, 95.0, "ridge"),
        ("N_CIVIL_4", "Civil Lines Bus Station", 25.4540, 81.8410, 93.0, "ridge"),
        ("N_CANT_1", "Cantonment Hospital Gate", 25.4520, 81.8210, 95.5, "ridge"),
        ("N_CANT_2", "Cantonment South", 25.4450, 81.8150, 96.0, "ridge"),

        # Medical Core: Swaroop Rani Nehru (SRN) & MLN Medical College (~87 - 91m MSL)
        ("N_SRN_MAIN", "Swaroop Rani Nehru Hospital Gate", 25.4431, 81.8542, 90.0, "medical"),
        ("N_MLN_MAIN", "MLN Medical College Junction", 25.4410, 81.8520, 89.5, "medical"),
        ("N_DUFFERIN", "Dufferin Hospital Gate", 25.4385, 81.8380, 91.0, "medical"),
        ("N_TBS_BELI", "Tej Bahadur Sapru (Beli) Hospital", 25.4608, 81.8475, 86.5, "medical"),

        # Academic & Town Center (Georgetown, Colonelganj, University: ~88 - 92m MSL)
        ("N_GEO_1", "Georgetown Crossing", 25.4470, 81.8590, 89.0, "urban"),
        ("N_COLONEL_1", "Colonelganj Crossing", 25.4590, 81.8610, 87.5, "urban"),
        ("N_UNIV_1", "Prayagraj University Library", 25.4610, 81.8550, 88.0, "urban"),
        ("N_ALLEN_1", "Allenganj Chauraha", 25.4660, 81.8530, 86.0, "urban"),

        # Riverbank Lowlands (Daraganj, Sangam, Chhota Baghada, Beli Kachhar: ~74.5 - 77.5m MSL)
        ("N_DARA_1", "Daraganj Main Road", 25.4410, 81.8740, 78.5, "lowland"),
        ("N_DARA_GHAT", "Daraganj River Ghat Road", 25.4380, 81.8810, 75.2, "lowland_critical"),
        ("N_SANGAM_1", "Sangam Bund Marg", 25.4330, 81.8790, 77.5, "lowland"),
        ("N_SANGAM_GHAT", "Triveni Sangam Ghat Point", 25.4299, 81.8844, 74.6, "lowland_critical"),
        ("N_BAGHADA_1", "Chhota Baghada Crossing", 25.4650, 81.8680, 75.8, "lowland_critical"),
        ("N_BAGAMBARI", "Bagambari Gaddi / Riverbank", 25.4550, 81.8720, 75.4, "lowland_critical"),
        ("N_BELI_KACHHAR", "Beli Kachhar Low Road", 25.4680, 81.8440, 75.3, "lowland_critical"),

        # Yamuna South & Kareli Lowlands (~75.5 - 82m MSL)
        ("N_KARELI_1", "Kareli 60-Feet Road", 25.4240, 81.8150, 81.0, "lowland"),
        ("N_KARELI_LOW", "Kareli Lowland Embankment", 25.4180, 81.8100, 75.5, "lowland_critical"),
        ("N_SARASWATI_GHAT", "Saraswati Ghat / Kydganj", 25.4230, 81.8420, 75.8, "lowland"),
        ("N_FORT_1", "Akbar Fort Outer Road", 25.4280, 81.8720, 82.5, "urban"),

        # Major Bridges (Bridges elevate deck above floodwaters: 90 - 93m MSL)
        # Shastri Bridge across Ganga (Connecting Daraganj <-> Jhusi)
        ("N_SHASTRI_WEST", "Shastri Bridge West Approach (Daraganj)", 25.4420, 81.8770, 84.0, "bridge_approach"),
        ("N_SHASTRI_DECK", "Shastri Bridge Deck (Mid-Ganga)", 25.4380, 81.8920, 92.5, "bridge_deck"),
        ("N_SHASTRI_EAST", "Shastri Bridge East Approach (Jhusi)", 25.4350, 81.9050, 85.0, "bridge_approach"),

        # Curzon / Phaphamau Bridge across Ganga (Teliyarganj <-> Phaphamau)
        ("N_CURZON_SOUTH", "Phaphamau Bridge South (Teliyarganj)", 25.4850, 81.8450, 85.0, "bridge_approach"),
        ("N_CURZON_DECK", "Phaphamau Bridge Deck (Mid-Ganga)", 25.4920, 81.8420, 91.5, "bridge_deck"),
        ("N_CURZON_NORTH", "Phaphamau North Approach", 25.4980, 81.8390, 86.0, "bridge_approach"),

        # New Yamuna Bridge & Old Naini Bridge (Yamuna Crossing)
        ("N_NAINI_NORTH", "New Yamuna Bridge North Approach", 25.4270, 81.8540, 86.5, "bridge_approach"),
        ("N_NAINI_DECK", "New Yamuna Bridge Deck (Mid-Yamuna)", 25.4170, 81.8600, 91.0, "bridge_deck"),
        ("N_NAINI_SOUTH", "Naini South Approach / Industrial Gate", 25.4050, 81.8670, 86.0, "bridge_approach"),

        # Railway & Transit Hubs
        ("N_STATION_1", "Prayagraj Junction (Civil Lines side)", 25.4450, 81.8310, 93.0, "transit"),
        ("N_STATION_2", "Prayagraj Junction (City side)", 25.4420, 81.8290, 92.0, "transit"),
        ("N_KHULDABAD", "Khuldabad GT Road Crossing", 25.4360, 81.8220, 90.0, "urban"),
    ]

    for n_id, name, lat, lon, elev, zone in nodes_data:
        G.add_node(n_id, name=name, y=lat, x=lon, elevation_m=elev, zone_type=zone)

    # Define realistic road links
    # (u, v, name, highway, maxweight, maxheight, width, is_bridge, deck_elev)
    edges_def = [
        # Central Ridge Arterials
        ("N_CIVIL_1", "N_CIVIL_2", "Mahatma Gandhi Marg North", "primary", 30.0, 4.5, 14.0, False, None),
        ("N_CIVIL_1", "N_CIVIL_3", "High Court Link Road", "primary", 30.0, 4.5, 12.0, False, None),
        ("N_CIVIL_1", "N_CIVIL_4", "Civil Lines Bus Corridor", "primary", 35.0, 4.5, 14.0, False, None),
        ("N_CIVIL_3", "N_CANT_1", "Cantonment Avenue Road", "secondary", 25.0, 4.2, 10.0, False, None),
        ("N_CANT_1", "N_CANT_2", "Military Hospital South Line", "tertiary", 20.0, 4.0, 8.0, False, None),
        ("N_CIVIL_1", "N_STATION_1", "Station Approach Road", "primary", 30.0, 4.5, 12.0, False, None),
        ("N_STATION_1", "N_STATION_2", "Junction Overbridge Line", "primary", 25.0, 4.2, 10.0, False, None),
        ("N_STATION_2", "N_KHULDABAD", "GT Road City Sector", "primary", 40.0, 4.5, 14.0, False, None),
        ("N_KHULDABAD", "N_KARELI_1", "Khuldabad-Kareli Link Road", "secondary", 25.0, 4.0, 9.0, False, None),
        ("N_CIVIL_4", "N_DUFFERIN", "Kutchery to Dufferin Road", "secondary", 20.0, 4.0, 9.0, False, None),
        ("N_DUFFERIN", "N_MLN_MAIN", "Medical Enclave Avenue", "primary", 30.0, 4.5, 12.0, False, None),
        ("N_MLN_MAIN", "N_SRN_MAIN", "Emergency Trauma Corridor", "primary", 35.0, 4.8, 14.0, False, None),

        # Academic & Town Center
        ("N_CIVIL_2", "N_UNIV_1", "University Road North", "primary", 25.0, 4.2, 12.0, False, None),
        ("N_UNIV_1", "N_TBS_BELI", "Beli Hospital Bypass", "secondary", 25.0, 4.2, 10.0, False, None),
        ("N_UNIV_1", "N_ALLEN_1", "Allenganj Main Road", "secondary", 20.0, 4.0, 9.0, False, None),
        ("N_CIVIL_4", "N_GEO_1", "Tagore Town - Georgetown Marg", "primary", 25.0, 4.2, 12.0, False, None),
        ("N_GEO_1", "N_COLONEL_1", "Colonelganj Arterial", "secondary", 25.0, 4.0, 10.0, False, None),
        ("N_GEO_1", "N_SRN_MAIN", "Georgetown to SRN Road", "secondary", 25.0, 4.0, 10.0, False, None),

        # Connection to Lowlands: Daraganj, Sangam, Chhota Baghada
        ("N_GEO_1", "N_DARA_1", "Daraganj Access Highway", "primary", 30.0, 4.2, 12.0, False, None),
        ("N_DARA_1", "N_DARA_GHAT", "Daraganj Riverbank Ghat Road", "residential", 12.0, 3.5, 6.0, False, None),
        ("N_DARA_1", "N_SANGAM_1", "Sangam Bund Road (High Embankment)", "primary", 25.0, 4.0, 10.0, False, None),
        ("N_SANGAM_1", "N_SANGAM_GHAT", "Triveni Sangam Pilgrimage Access", "unclassified", 10.0, 3.2, 6.5, False, None),
        ("N_DARA_1", "N_SHASTRI_WEST", "Shastri Bridge West Incline", "primary", 40.0, 4.8, 14.0, False, None),
        ("N_COLONEL_1", "N_BAGAMBARI", "Bagambari Gaddi Lowland Street", "residential", 12.0, 3.5, 6.0, False, None),
        ("N_COLONEL_1", "N_BAGHADA_1", "Chhota Baghada Floodway Lane", "residential", 10.0, 3.2, 5.5, False, None),
        ("N_BAGHADA_1", "N_BAGAMBARI", "Riverbank Marginal Bandh Road", "residential", 10.0, 3.2, 5.0, False, None),
        ("N_TBS_BELI", "N_BELI_KACHHAR", "Beli Lowland Kachhar Lane", "residential", 10.0, 3.2, 5.0, False, None),

        # Shastri Bridge Corridor (Major Bridge across Ganga)
        ("N_SHASTRI_WEST", "N_SHASTRI_DECK", "Shastri Bridge Ganga Span West", "trunk", 45.0, 5.0, 16.0, True, 92.5),
        ("N_SHASTRI_DECK", "N_SHASTRI_EAST", "Shastri Bridge Ganga Span East", "trunk", 45.0, 5.0, 16.0, True, 92.5),

        # Phaphamau / Curzon Bridge Corridor across Ganga
        ("N_ALLEN_1", "N_CURZON_SOUTH", "Teliyarganj Phaphamau Corridor", "primary", 35.0, 4.5, 12.0, False, None),
        ("N_CURZON_SOUTH", "N_CURZON_DECK", "Phaphamau Bridge River Span", "primary", 35.0, 4.5, 12.0, True, 91.5),
        ("N_CURZON_DECK", "N_CURZON_NORTH", "Phaphamau North Ramp", "primary", 35.0, 4.5, 12.0, False, None),

        # Yamuna Crossing & Naini Bridges
        ("N_SRN_MAIN", "N_NAINI_NORTH", "SRN to Yamuna Bridge Express Road", "primary", 35.0, 4.5, 14.0, False, None),
        ("N_NAINI_NORTH", "N_NAINI_DECK", "New Yamuna Cable-Stayed Bridge", "trunk", 45.0, 5.0, 16.0, True, 91.0),
        ("N_NAINI_DECK", "N_NAINI_SOUTH", "Naini Ramp to Industrial Area", "trunk", 45.0, 5.0, 16.0, False, None),

        # South Lowlands: Saraswati Ghat & Kareli
        ("N_DUFFERIN", "N_SARASWATI_GHAT", "Kydganj to Saraswati Ghat", "secondary", 18.0, 3.8, 8.0, False, None),
        ("N_SARASWATI_GHAT", "N_FORT_1", "Yamuna Embankment Road", "secondary", 20.0, 4.0, 8.5, False, None),
        ("N_FORT_1", "N_SANGAM_1", "Fort East Sangam Link", "secondary", 20.0, 4.0, 9.0, False, None),
        ("N_KARELI_1", "N_KARELI_LOW", "Kareli Lowland Sector 4", "residential", 12.0, 3.4, 6.0, False, None),
        ("N_KARELI_1", "N_SARASWATI_GHAT", "Kareli-Kydganj Riverside Road", "secondary", 20.0, 3.8, 8.0, False, None),
    ]

    rivers = get_prayagraj_river_centerlines()
    base_river_level = 74.0

    speed_map = {
        "trunk": 65.0,
        "motorway": 75.0,
        "primary": 50.0,
        "secondary": 40.0,
        "tertiary": 30.0,
        "residential": 22.0,
        "unclassified": 20.0
    }

    # Add edges bidirectionally
    edge_idx = 0
    for u, v, name, hw, max_wt, max_ht, width, is_br, deck_elev in edges_def:
        u_lat = G.nodes[u]["y"]
        u_lon = G.nodes[u]["x"]
        u_elev = G.nodes[u]["elevation_m"]

        v_lat = G.nodes[v]["y"]
        v_lon = G.nodes[v]["x"]
        v_elev = G.nodes[v]["elevation_m"]

        length_m = round(haversine_distance_m(u_lat, u_lon, v_lat, v_lon), 1)
        mean_elev = round((u_elev + v_elev) / 2.0, 2)
        slope_pct = round(abs(u_elev - v_elev) / max(10.0, length_m) * 100.0, 2)

        mid_lat = (u_lat + v_lat) / 2.0
        mid_lon = (u_lon + v_lon) / 2.0
        dist_to_river_m = round(compute_dist_to_rivers_m(mid_lat, mid_lon, rivers), 1)

        # Height Above Nearest Drainage proxy
        hand_m = round(max(0.1, mean_elev - base_river_level), 2)
        # Wetness index proxy
        wetness_idx = round(math.log(100.0 / (max(0.1, slope_pct) + 0.05)), 2)

        speed_kph = speed_map.get(hw, 30.0)
        travel_time_sec = round(length_m / (speed_kph * 1000.0 / 3600.0), 1)

        edge_attrs = {
            "edge_id": f"E_{edge_idx}",
            "name": name,
            "highway": hw,
            "length": length_m,
            "speed_kph": speed_kph,
            "travel_time_sec": travel_time_sec,
            "elevation_m": mean_elev,
            "slope": slope_pct,
            "dist_to_river_m": dist_to_river_m,
            "hand_m": hand_m,
            "wetness_index": wetness_idx,
            "is_bridge": is_br,
            "bridge_deck_elevation_m": deck_elev if is_br else None,
            "maxweight": max_wt,
            "maxheight": max_ht,
            "width": width,
            "geometry": [
                [u_lon, u_lat],
                [round((u_lon + v_lon) / 2.0 + 0.0004, 6), round((u_lat + v_lat) / 2.0 + 0.0003, 6)],
                [v_lon, v_lat],
            ],
        }

        # Add both forward and reverse
        G.add_edge(u, v, key=0, **edge_attrs)
        rev_attrs = dict(edge_attrs)
        rev_attrs["edge_id"] = f"E_{edge_idx}_rev"
        rev_attrs["geometry"] = list(reversed(edge_attrs["geometry"]))
        G.add_edge(v, u, key=0, **rev_attrs)
        edge_idx += 1

    return G


def _build_city_graph(
    graph_name: str,
    nodes_data: List[Tuple[str, str, float, float, float, str]],
    edges_def: List[Tuple[str, str, str, str, float, float, float, bool, Optional[float], Optional[List[List[float]]]]],
    rivers: List[List[Tuple[float, float]]],
    base_river_level: float,
) -> nx.MultiDiGraph:
    G = nx.MultiDiGraph()
    G.graph["crs"] = "EPSG:4326"
    G.graph["name"] = graph_name
    G.graph["graph_source"] = "city_road_network"

    for n_id, name, lat, lon, elev, zone in nodes_data:
        G.add_node(n_id, name=name, y=lat, x=lon, elevation_m=elev, zone_type=zone)

    speed_map = {
        "trunk": 65.0,
        "motorway": 75.0,
        "primary": 48.0,
        "secondary": 38.0,
        "tertiary": 28.0,
        "residential": 22.0,
    }

    for idx, (u, v, name, hw, max_wt, max_ht, width, is_br, deck_elev, mid_pts) in enumerate(edges_def):
        u_lat, u_lon, u_elev = G.nodes[u]["y"], G.nodes[u]["x"], G.nodes[u]["elevation_m"]
        v_lat, v_lon, v_elev = G.nodes[v]["y"], G.nodes[v]["x"], G.nodes[v]["elevation_m"]

        geom = [[u_lon, u_lat]] + (mid_pts or [[round((u_lon + v_lon) / 2.0, 6), round((u_lat + v_lat) / 2.0, 6)]]) + [[v_lon, v_lat]]
        length_m = 0.0
        for p1, p2 in zip(geom[:-1], geom[1:]):
            length_m += haversine_distance_m(p1[1], p1[0], p2[1], p2[0])
        length_m = round(length_m, 1)

        mean_elev = round((u_elev + v_elev) / 2.0, 2)
        slope_pct = round(abs(u_elev - v_elev) / max(10.0, length_m) * 100.0, 2)
        dist_to_river_m = round(compute_dist_to_rivers_m((u_lat + v_lat) / 2.0, (u_lon + v_lon) / 2.0, rivers), 1)
        hand_m = round(max(0.1, mean_elev - base_river_level), 2)
        wetness_idx = round(math.log(100.0 / (max(0.1, slope_pct) + 0.05)), 2)
        speed_kph = speed_map.get(hw, 30.0)
        travel_time_sec = round(length_m / (speed_kph * 1000.0 / 3600.0), 1)

        attrs = {
            "edge_id": f"E_{idx}",
            "name": name,
            "highway": hw,
            "length": length_m,
            "speed_kph": speed_kph,
            "travel_time_sec": travel_time_sec,
            "elevation_m": mean_elev,
            "slope": slope_pct,
            "dist_to_river_m": dist_to_river_m,
            "hand_m": hand_m,
            "wetness_index": wetness_idx,
            "is_bridge": is_br,
            "bridge_deck_elevation_m": deck_elev if is_br else None,
            "maxweight": max_wt,
            "maxheight": max_ht,
            "width": width,
            "geometry": geom,
        }
        G.add_edge(u, v, key=0, **attrs)
        rev = dict(attrs)
        rev["edge_id"] = f"E_{idx}_rev"
        rev["geometry"] = list(reversed(geom))
        G.add_edge(v, u, key=0, **rev)
    return G


def generate_lucknow_network() -> nx.MultiDiGraph:
    """Dedicated multi-corridor road network for Lucknow (Gomti River basin)."""
    nodes = [
        ("LKO_HAZRAT", "Hazratganj Crossing (Vidhan Sabha Marg)", 26.8467, 80.9462, 124.5, "ridge"),
        ("LKO_CHARBAGH", "Charbagh Junction Station", 26.8318, 80.9225, 123.0, "transit"),
        ("LKO_KGMU", "KGMU Trauma Center (Chowk)", 26.8680, 80.9160, 122.0, "medical"),
        ("LKO_GOMTI_BRG", "Gomti Barrage Road", 26.8520, 80.9750, 113.5, "lowland_critical"),
        ("LKO_LOHIA_PATH", "Lohia Path Elevated Flyover", 26.8540, 80.9855, 125.0, "bridge_deck"),
        ("LKO_POLYTECHNIC", "Polytechnic Chauraha (Faizabad Rd)", 26.8720, 80.9960, 123.5, "urban"),
        ("LKO_GOMTINAGAR", "Gomti Nagar Extension (Janeshwar)", 26.8380, 81.0030, 117.5, "lowland"),
        ("LKO_EKANA", "Ekana Disaster Relief & Evacuation Hub", 26.8080, 81.0150, 121.0, "urban"),
        ("LKO_SHAHEED_E", "Shaheed Path Elevated East", 26.7980, 80.9920, 126.5, "bridge_deck"),
        ("LKO_SHAHEED_W", "Shaheed Path Ring Junction (Kanpur Rd)", 26.7830, 80.9020, 126.0, "bridge_deck"),
        ("LKO_SGPGI", "SGPGI Apex Medical & Research Center", 26.7550, 80.9400, 124.0, "medical"),
        ("LKO_TELIBAGH", "Telibagh Raebareli Road", 26.7880, 80.9440, 120.5, "urban"),
    ]
    edges = [
        ("LKO_HAZRAT", "LKO_CHARBAGH", "Vidhan Sabha Marg", "primary", 35.0, 4.5, 14.0, False, None, [[80.9350, 26.8390]]),
        ("LKO_HAZRAT", "LKO_KGMU", "Mahatma Gandhi - Shahmina Road", "primary", 30.0, 4.5, 12.0, False, None, [[80.9310, 26.8580]]),
        ("LKO_HAZRAT", "LKO_GOMTI_BRG", "Gomti Barrage Link Road", "secondary", 20.0, 4.0, 10.0, False, None, [[80.9610, 26.8495]]),
        ("LKO_HAZRAT", "LKO_LOHIA_PATH", "Vikramaditya - Lohia Path", "trunk", 45.0, 5.0, 16.0, True, 125.0, [[80.9660, 26.8510]]),
        ("LKO_GOMTI_BRG", "LKO_LOHIA_PATH", "Gomti Riverfront Underpass", "residential", 15.0, 3.6, 8.0, False, None, [[80.9800, 26.8530]]),
        ("LKO_LOHIA_PATH", "LKO_POLYTECHNIC", "Ayodhya Road Elevated Link", "primary", 35.0, 4.8, 14.0, False, None, [[80.9910, 26.8630]]),
        ("LKO_LOHIA_PATH", "LKO_GOMTINAGAR", "Gomti Nagar Flyover Road", "primary", 35.0, 4.5, 14.0, False, None, [[80.9950, 26.8460]]),
        ("LKO_GOMTINAGAR", "LKO_EKANA", "Amar Shaheed Path North", "trunk", 45.0, 5.0, 16.0, False, None, [[81.0095, 26.8230]]),
        ("LKO_EKANA", "LKO_SHAHEED_E", "Shaheed Path Elevated Corridor", "trunk", 45.0, 5.0, 18.0, True, 126.5, [[81.0040, 26.8030]]),
        ("LKO_SHAHEED_E", "LKO_TELIBAGH", "Shaheed Path - Raebareli Spur", "trunk", 45.0, 5.0, 16.0, True, 126.0, [[80.9680, 26.7930]]),
        ("LKO_TELIBAGH", "LKO_SGPGI", "Raebareli Road (NH-30)", "primary", 40.0, 4.8, 14.0, False, None, [[80.9420, 26.7715]]),
        ("LKO_CHARBAGH", "LKO_TELIBAGH", "Cantonment - Telibagh Road", "primary", 30.0, 4.5, 12.0, False, None, [[80.9330, 26.8100]]),
        ("LKO_CHARBAGH", "LKO_SHAHEED_W", "Kanpur Road (NH-27)", "trunk", 45.0, 5.0, 16.0, False, None, [[80.9120, 26.8070]]),
        ("LKO_SHAHEED_W", "LKO_SGPGI", "Shaheed Path South Bypass", "trunk", 45.0, 5.0, 16.0, True, 126.0, [[80.9210, 26.7690]]),
    ]
    gomti = [[(26.8850, 80.9100), (26.8650, 80.9450), (26.8520, 80.9750), (26.8320, 81.0100)]]
    return _build_city_graph("Lucknow Drivable Emergency Network", nodes, edges, gomti, base_river_level=112.0)


def generate_agra_network() -> nx.MultiDiGraph:
    """Dedicated multi-corridor road network for Agra (Yamuna River basin)."""
    nodes = [
        ("AGR_SN_MED", "SN Medical College & Emergency Hospital", 27.1820, 78.0050, 169.0, "medical"),
        ("AGR_BHAGWAN", "Bhagwan Talkies Crossing (MG Road)", 27.2040, 78.0010, 171.0, "ridge"),
        ("AGR_SIKANDRA", "Sikandra NH-19 Junction", 27.2180, 77.9520, 172.0, "urban"),
        ("AGR_WATERWORKS", "Waterworks Crossing (Yamuna Bridge)", 27.2030, 78.0270, 162.0, "lowland"),
        ("AGR_STRACHEY", "Strachey Bridge Yamuna Span", 27.1950, 78.0320, 168.5, "bridge_deck"),
        ("AGR_YAMUNA_KINARA", "Yamuna Kinara Lowland Road", 27.1810, 78.0290, 154.5, "lowland_critical"),
        ("AGR_BIJLI_GHAR", "Bijli Ghar Bus Stand", 27.1795, 78.0155, 166.0, "urban"),
        ("AGR_SADAR", "Sadar Bazaar / Mall Road Crossing", 27.1610, 78.0120, 168.0, "urban"),
        ("AGR_FATEHABAD", "Fatehabad Road - Taj Nagari", 27.1630, 78.0460, 167.0, "urban"),
        ("AGR_TAJ_RELIEF", "Taj Heritage Disaster Relief Center", 27.1750, 78.0420, 165.0, "urban"),
        ("AGR_SHAMSHABAD", "Shamshabad Road Ring Link", 27.1450, 78.0350, 169.5, "ridge"),
    ]
    edges = [
        ("AGR_SIKANDRA", "AGR_BHAGWAN", "NH-19 Agra Mathura Highway", "trunk", 45.0, 5.0, 16.0, False, None, [[77.9760, 27.2110]]),
        ("AGR_BHAGWAN", "AGR_SN_MED", "Mahatma Gandhi Road (MG Road)", "primary", 35.0, 4.5, 14.0, False, None, [[78.0030, 27.1930]]),
        ("AGR_BHAGWAN", "AGR_WATERWORKS", "NH-19 Inner Ring Approach", "trunk", 45.0, 5.0, 16.0, False, None, [[78.0140, 27.2035]]),
        ("AGR_WATERWORKS", "AGR_STRACHEY", "Strachey Bridge Approach", "primary", 35.0, 4.8, 14.0, True, 168.5, [[78.0295, 27.1990]]),
        ("AGR_STRACHEY", "AGR_TAJ_RELIEF", "Yamuna Eastern Link Road", "primary", 35.0, 4.5, 12.0, False, None, [[78.0370, 27.1850]]),
        ("AGR_WATERWORKS", "AGR_YAMUNA_KINARA", "Yamuna Kinara Riverfront Road", "residential", 15.0, 3.6, 8.0, False, None, [[78.0285, 27.1920]]),
        ("AGR_YAMUNA_KINARA", "AGR_BIJLI_GHAR", "Agra Fort Station Road", "secondary", 22.0, 4.0, 10.0, False, None, [[78.0220, 27.1800]]),
        ("AGR_SN_MED", "AGR_BIJLI_GHAR", "Chhipitola - Raja Mandi Road", "primary", 30.0, 4.5, 12.0, False, None, [[78.0100, 27.1808]]),
        ("AGR_SN_MED", "AGR_SADAR", "MG Road South Extension", "primary", 35.0, 4.5, 14.0, False, None, [[78.0085, 27.1715]]),
        ("AGR_SADAR", "AGR_SHAMSHABAD", "Agra Cantonment - Shamshabad Link", "primary", 35.0, 4.5, 12.0, False, None, [[78.0235, 27.1530]]),
        ("AGR_SHAMSHABAD", "AGR_FATEHABAD", "Agra Inner Ring Road East", "trunk", 45.0, 5.0, 16.0, True, 169.5, [[78.0405, 27.1540]]),
        ("AGR_FATEHABAD", "AGR_TAJ_RELIEF", "Fatehabad Road Corridor", "primary", 35.0, 4.8, 14.0, False, None, [[78.0440, 27.1690]]),
        ("AGR_BIJLI_GHAR", "AGR_FATEHABAD", "Taj East Gate Road", "secondary", 25.0, 4.2, 10.0, False, None, [[78.0310, 27.1710]]),
    ]
    yamuna = [[(27.2200, 78.0180), (27.1950, 78.0320), (27.1810, 78.0290), (27.1650, 78.0480)]]
    return _build_city_graph("Agra Drivable Emergency Network", nodes, edges, yamuna, base_river_level=153.0)


def generate_varanasi_network() -> nx.MultiDiGraph:
    """Dedicated multi-corridor road network for Varanasi (Ganga & Varuna River basin)."""
    nodes = [
        ("VNS_BHU", "BHU Sir Sunderlal Apex Trauma Center", 25.2750, 82.9980, 80.5, "medical"),
        ("VNS_LANKA", "Lanka Crossing (BHU Gate)", 25.2795, 82.9990, 79.0, "urban"),
        ("VNS_ASSI", "Assi Ghat Riverfront Road", 25.2890, 83.0065, 65.5, "lowland_critical"),
        ("VNS_DASHASHWAMEDH", "Dashashwamedh / Godowlia Ghat Road", 25.3075, 83.0100, 66.0, "lowland_critical"),
        ("VNS_GHATS_SAR", "Kashi Ghats NDRF Water Rescue Base", 25.3100, 83.0120, 68.0, "lowland"),
        ("VNS_GODOWLIA", "Godowlia - Maidagin Arterial", 25.3110, 83.0040, 76.5, "urban"),
        ("VNS_CANTT", "Varanasi Cantt Junction & District Hub", 25.3270, 82.9860, 82.5, "ridge"),
        ("VNS_SAMPURNANAND", "Sampurnanand Multi-Purpose Relief Shelter", 25.3280, 82.9850, 82.0, "ridge"),
        ("VNS_SIGRA", "Sigra - Rathyatra Elevated Corridor", 25.3115, 82.9910, 81.0, "ridge"),
        ("VNS_MAHAMOORGANJ", "Mahmoorganj - Manduadih Link", 25.3010, 82.9780, 81.5, "urban"),
        ("VNS_RAJGHAT_BRG", "Malviya (Rajghat) Ganga Bridge", 25.3250, 83.0350, 84.0, "bridge_deck"),
        ("VNS_SARNATH", "Sarnath Elevated Ring Arterial", 25.3680, 83.0250, 85.0, "ridge"),
    ]
    edges = [
        ("VNS_BHU", "VNS_LANKA", "BHU Trauma - Lanka Road", "primary", 35.0, 4.5, 14.0, False, None, [[82.9985, 25.2772]]),
        ("VNS_LANKA", "VNS_ASSI", "Lanka - Assi Ghat Link", "secondary", 22.0, 4.0, 10.0, False, None, [[83.0030, 25.2840]]),
        ("VNS_ASSI", "VNS_DASHASHWAMEDH", "Ganga Ghat Lowland Corridor", "residential", 15.0, 3.6, 8.0, False, None, [[83.0085, 25.2980]]),
        ("VNS_DASHASHWAMEDH", "VNS_GHATS_SAR", "Kashi Vishwanath Ghat Access", "secondary", 18.0, 3.8, 9.0, False, None, [[83.0110, 25.3088]]),
        ("VNS_DASHASHWAMEDH", "VNS_GODOWLIA", "Godowlia Chowk Link", "primary", 25.0, 4.2, 11.0, False, None, [[83.0070, 25.3092]]),
        ("VNS_GODOWLIA", "VNS_CANTT", "Maidagin - Cantt Station Road", "primary", 32.0, 4.5, 13.0, False, None, [[82.9950, 25.3190]]),
        ("VNS_LANKA", "VNS_SIGRA", "Durgakund - Rathyatra Elevated Road", "primary", 38.0, 4.8, 14.0, False, None, [[82.9950, 25.2955]]),
        ("VNS_SIGRA", "VNS_CANTT", "Sigra - Cantt Flyover", "trunk", 45.0, 5.0, 16.0, True, 82.0, [[82.9885, 25.3190]]),
        ("VNS_CANTT", "VNS_SAMPURNANAND", "Cantt - Sampurnanand Relief Link", "primary", 35.0, 4.8, 14.0, False, None, [[82.9855, 25.3275]]),
        ("VNS_LANKA", "VNS_MAHAMOORGANJ", "DLW - Manduadih Bypass", "trunk", 42.0, 5.0, 15.0, False, None, [[82.9885, 25.2900]]),
        ("VNS_MAHAMOORGANJ", "VNS_SIGRA", "Mahmoorganj - Sigra Arterial", "primary", 35.0, 4.8, 14.0, False, None, [[82.9845, 25.3060]]),
        ("VNS_MAHAMOORGANJ", "VNS_CANTT", "Manduadih - Cantt Elevated Link", "trunk", 45.0, 5.0, 16.0, True, 82.5, [[82.9810, 25.3140]]),
        ("VNS_GHATS_SAR", "VNS_RAJGHAT_BRG", "Rajghat Bridge West Approach", "primary", 35.0, 4.8, 14.0, True, 84.0, [[83.0235, 25.3175]]),
        ("VNS_CANTT", "VNS_RAJGHAT_BRG", "GT Road - Rajghat Corridor", "trunk", 45.0, 5.0, 16.0, False, None, [[83.0105, 25.3260]]),
        ("VNS_RAJGHAT_BRG", "VNS_SARNATH", "Sarnath Ring Road North", "trunk", 45.0, 5.0, 16.0, False, None, [[83.0300, 25.3465]]),
        ("VNS_CANTT", "VNS_SARNATH", "Pandeypur - Sarnath Highway", "primary", 40.0, 4.8, 14.0, False, None, [[83.0055, 25.3475]]),
    ]
    ganga = [[(25.2720, 83.0080), (25.2890, 83.0090), (25.3075, 83.0130), (25.3250, 83.0350)]]
    return _build_city_graph("Varanasi Drivable Emergency Network", nodes, edges, ganga, base_river_level=64.0)


def build_or_load_graph(region_id: str = "prayagraj", force_refresh: bool = False) -> nx.MultiDiGraph:
    """
    Loads road network from local JSON cache if present, otherwise generates
    or fetches the network and caches it.
    """
    cache_file = DATA_DIR / f"{region_id}_road_graph.json"

    if cache_file.exists() and not force_refresh:
        logger.info(f"Loading cached graph for region '{region_id}' from {cache_file}")
        try:
            with open(cache_file, "r", encoding="utf-8") as f:
                data = json.load(f)
            G = nx.MultiDiGraph()
            G.graph.update(data.get("graph", {}))
            for n_id, attrs in data.get("nodes", {}).items():
                G.add_node(n_id, **attrs)
            for edge in data.get("edges", []):
                u = edge["u"]
                v = edge["v"]
                key = edge.get("key", 0)
                attrs = edge["attrs"]
                G.add_edge(u, v, key=key, **attrs)
            logger.info(f"Successfully loaded graph with {len(G.nodes)} nodes, {len(G.edges)} edges.")
            return G
        except Exception as e:
            logger.warning(f"Error reading cache file: {e}. Rebuilding graph.")

    logger.info(f"Building road network graph for region '{region_id}'...")
    if region_id == "prayagraj":
        G = generate_synthetic_prayagraj_network()
    elif region_id == "lucknow":
        G = generate_lucknow_network()
    elif region_id == "agra":
        G = generate_agra_network()
    elif region_id == "varanasi":
        G = generate_varanasi_network()
    else:
        # Fallback or generic synthesis for other regional presets
        reg = region_manager.get_region(region_id)
        center = reg.get("center", {"lat": 25.4358, "lon": 81.8463})
        G = generate_synthetic_prayagraj_network()
        G.graph["graph_source"] = "center_shifted_estimate"
        # Shift coordinate center for region
        lat_shift = center["lat"] - 25.4358
        lon_shift = center["lon"] - 81.8463
        for n, attrs in G.nodes(data=True):
            attrs["y"] += lat_shift
            attrs["x"] += lon_shift
        for u, v, k, attrs in G.edges(keys=True, data=True):
            attrs["geometry"] = [
                [coords[0] + lon_shift, coords[1] + lat_shift]
                for coords in attrs["geometry"]
            ]

    # Save to JSON cache
    save_graph_to_cache(G, cache_file)
    return G

def save_graph_to_cache(G: nx.MultiDiGraph, cache_file: Path) -> None:
    serializable = {
        "graph": dict(G.graph),
        "nodes": {n: dict(attrs) for n, attrs in G.nodes(data=True)},
        "edges": [
            {"u": u, "v": v, "key": k, "attrs": dict(attrs)}
            for u, v, k, attrs in G.edges(keys=True, data=True)
        ]
    }
    with open(cache_file, "w", encoding="utf-8") as f:
        json.dump(serializable, f, indent=2)
    logger.info(f"Saved graph cache to {cache_file} ({len(G.nodes)} nodes, {len(G.edges)} edges).")

def graph_to_geojson_features(G: nx.MultiDiGraph) -> List[Dict[str, Any]]:
    features = []
    for u, v, k, attrs in G.edges(keys=True, data=True):
        geom = attrs.get("geometry")
        if not geom:
            u_node = G.nodes[u]
            v_node = G.nodes[v]
            geom = [[u_node["x"], u_node["y"]], [v_node["x"], v_node["y"]]]
        props = {k_: v_ for k_, v_ in attrs.items() if k_ != "geometry"}
        props["u"] = u
        props["v"] = v
        features.append({
            "type": "Feature",
            "geometry": {
                "type": "LineString",
                "coordinates": geom
            },
            "properties": props
        })
    return features

def graph_nodes_to_geojson_features(G: nx.MultiDiGraph) -> List[Dict[str, Any]]:
    features = []
    for n_id, attrs in G.nodes(data=True):
        features.append({
            "type": "Feature",
            "geometry": {
                "type": "Point",
                "coordinates": [attrs["x"], attrs["y"]]
            },
            "properties": {
                "id": n_id,
                **attrs
            }
        })
    return features

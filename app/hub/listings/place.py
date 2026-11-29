"""Where an owner teaches, as the hub stores it: a grid cell, never a point [0051].

The owner gives a place as ``latitude,longitude`` -- typed, pasted from a
map app, or read from their own device by the web app. It is snapped here,
before anything is stored, to a cell of the
:data:`~app.db.models.HUB_PLACE_CELLS_PER_DEGREE` grid: about 550 by 500
metres in Bangladesh. The point given is never kept, so a tutor teaching at
home does not publish the home. Every distance and every map pin is
computed from the cell's centre.

**No floating point.** The text is read as integer millionths of a degree
and the cell index computed by integer rounding, half up, so a place is
snapped the same way on every machine, and the money module's ``decimal``
ban is respected because nothing here needs a decimal.
"""

from __future__ import annotations

import re
from typing import Final

from app.db.models import (
    HUB_PLACE_CELLS_PER_DEGREE,
    HUB_PLACE_LAT_CELLS,
    HUB_PLACE_LNG_CELLS,
)
from app.errors import ValidationError

__all__ = ["cell_text", "snap"]

#: A place as typed: two decimal numbers, comma-separated, any spaces.
_PLACE: Final[re.Pattern[str]] = re.compile(
    r"\s*(?P<lat>[0-9]{1,2})(?:\.(?P<lat_dec>[0-9]{1,10}))?\s*,"
    r"\s*(?P<lng>[0-9]{1,3})(?:\.(?P<lng_dec>[0-9]{1,10}))?\s*"
)

#: Millionths of a degree per grid cell.
_MICRO_PER_CELL: Final[int] = 1_000_000 // HUB_PLACE_CELLS_PER_DEGREE


def _micro(whole: str, fraction: str | None) -> int:
    """Read a non-negative decimal as integer millionths, cutting beyond six.

    :param whole: The digits before the point
    :param fraction: The digits after it, or None
    :return: The value in millionths of a degree
    """
    return int(whole) * 1_000_000 + int(((fraction or "") + "000000")[:6])


def _cell(micro: int) -> int:
    """Snap millionths of a degree to the nearest cell index, half up.

    :param micro: The value in millionths of a degree
    :return: The cell index
    """
    return (micro + _MICRO_PER_CELL // 2) // _MICRO_PER_CELL


def snap(text: str) -> tuple[int, int]:
    """Read a place and snap it to its grid cell.

    :param text: ``latitude,longitude`` in decimal degrees
    :return: ``(lat_cell, lng_cell)``
    :raises ValidationError: It is not two numbers, or its cell lies
        outside Bangladesh; code ``HUB_PLACE_INVALID``
    """
    match = _PLACE.fullmatch(text)
    if match is None:
        raise ValidationError(code="HUB_PLACE_INVALID", message_key="hub.place_invalid")
    lat = _cell(_micro(match["lat"], match["lat_dec"]))
    lng = _cell(_micro(match["lng"], match["lng_dec"]))
    if not (
        HUB_PLACE_LAT_CELLS[0] <= lat <= HUB_PLACE_LAT_CELLS[1]
        and HUB_PLACE_LNG_CELLS[0] <= lng <= HUB_PLACE_LNG_CELLS[1]
    ):
        raise ValidationError(code="HUB_PLACE_INVALID", message_key="hub.place_invalid")
    return lat, lng


def cell_text(lat_cell: int, lng_cell: int) -> str:
    """Write a cell's centre as ``latitude,longitude`` to three decimals.

    :param lat_cell: The latitude cell index
    :param lng_cell: The longitude cell index
    :return: The centre, which is all the owner's screen shows back
    """
    lat = lat_cell * _MICRO_PER_CELL // 1000
    lng = lng_cell * _MICRO_PER_CELL // 1000
    return f"{lat // 1000}.{lat % 1000:03d},{lng // 1000}.{lng % 1000:03d}"

"""Caminhos partilhados para dados e cache em ~/.subludus.

Alguns módulos antigos ainda calculam os caminhos localmente. Novos
consumidores devem usar estas constantes para manter a pasta consistente.
"""

import os

# The root of everything. The name with a dot in front is what keeps it hidden
# in user folders.
LUDUS_FOLDER = os.path.join(os.path.expanduser("~"), ".subludus")

# Things that can be deleted without losing anything: if they disappear, they
# download again.
CACHE_FOLDER = os.path.join(LUDUS_FOLDER, "cache")

# Images that came from outside, saved exactly as they arrived.
CACHE_IMAGES_FOLDER = os.path.join(CACHE_FOLDER, "img")

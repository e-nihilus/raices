# Cartografía local

Datos de [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) de dominio público. El mapa es orientativo. Los límites y los centros urbanos están simplificados. La lista de localidades es parcial.

- [Países 1:50m](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_admin_0_countries.geojson)
- [Localidades 1:10m](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_populated_places.geojson)

Para regenerar los datos desde la raíz con los dos archivos descargados, ejecutar `python3 scripts/build-family-atlas.py ne_50m_admin_0_countries.geojson ne_10m_populated_places.geojson`. Los centros usan el identificador de Natural Earth y coordenadas en centésimas de grado, con la latitud invertida para SVG.

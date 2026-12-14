# Carta de experiencias · Showroom StoneFlex

App web de una sola pantalla para el asesor del showroom. Al tocar un producto de la carta, se envía un aviso silencioso a Telegram de la persona de servicio y la pantalla se reinicia sola en 3 segundos.

- `index.html`: la app (HTML, CSS y JS en un solo archivo). Configuración en el bloque `CONFIG`.
- `Code.gs`: puente en Google Apps Script que guarda el token del bot y reenvía el aviso a Telegram (y opcionalmente por correo).

El token del bot y los chat IDs van **solo** en las Propiedades del script de Apps Script, nunca en este repositorio.

Una línea de Latin Store House.

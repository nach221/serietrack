# SerieTrack

Aplicación web y móvil (Android via PWA o Capacitor) para **buscar series** y llevar un **seguimiento local por temporadas y capítulos**, con estética **azul y negro**.

## Qué incluye
- **Búsqueda automática con debounce (380 ms)** usando la API pública y gratuita de [TVMaze](https://www.tvmaze.com/api) (sin clave API), inspirada en la arquitectura de búsqueda observada en TV Time.
- **Mis series**: lista con barra de progreso, próximo capítulo pendiente y botón rápido para marcar el siguiente capítulo desde la lista.
- **Detalle por temporadas y capítulos**: acordeón por temporada, marcar/desmarcar capítulos individuales, botón **"Toda"** por temporada y **"Hasta aquí"** para marcar todos los capítulos anteriores de golpe.
- **Base de datos local pequeña (IndexedDB)**: almacena únicamente las series que sigues, sus capítulos y los IDs marcados como vistos, con **Exportar / Importar JSON** para copia de seguridad.

## Ejecutar en Web
```bash
npm install
npm run dev
```

## Compilar para producción
```bash
npm run build
```

## Usar en Android
1. **Como PWA (sin compilar APK)**: despliega `dist/` en HTTPS, ábrela en Chrome en Android y pulsa **Añadir a la pantalla de inicio**.
2. **Como APK nativa (Capacitor)**:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npx cap add android
   npm run build
   npx cap sync android
   npx cap open android
   ```
   (El archivo `capacitor.config.ts` ya está incluido y configurado con fondo `#050811`.)

# Fotos del mosaico de la portada (US-03.06, #532)

Las seis fotos se **generaron con IA** (Higgsfield, modelo `gpt_image_2_6`) para el proyecto el 07/12/2026. No son fotos de personas ni de objetos de nadie, así que no hay derechos de terceros ni nada que atribuir.

- Estilo común de los prompts: objeto cotidiano sobre una mesa o suelo de madera, en una habitación hogareña con luz natural de ventana, encuadre cuadrado, sin personas ni marcas visibles.
- Orden y categoría: 1 taladro (Herramientas), 2 bici urbana turquesa (Deporte), 3 luces y abanicos de fiesta (Fiestas), 4 cámara (Electrónica), 5 cortasetos con planta (Hogar y jardín), 6 proyector (Electrónica).
- Cada foto tiene `hero-N.webp` (480 px) y `hero-N@2x.webp` (960 px). `HeroMosaic` las ofrece con `srcset` por anchura y `sizes`, y el navegador elige la de 480 px en la práctica; las seis de 480 px suman menos de 200 KB (lo comprueba `tests/HeroMosaic.test.tsx`).
- Son decorativas (`alt=""`). Para cambiarlas, mantén los nombres y el peso.

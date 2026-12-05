# Mi Registro Diario

Registro personal de órdenes diarias de concreto de Jesus: una sola
base compartida (Supabase, fila `mi_registro_diario_v1` en la tabla
`collections`) que se ve igual en el teléfono y en las computadoras
de la oficina.

- Sin código de edición: **solo lectura** (ver, copiar el resumen del
  día y descargar el Excel).
- Con el código personal de 4 dígitos se activa la edición en ese
  equipo (el equipo lo recuerda). El código se guarda solo como hash
  en la fila `mi_registro_settings_v1`.
- Sitio estático (index.html + app.js + sync.js + styles.css),
  conectado a Vercel: cada push a `main` despliega solo.

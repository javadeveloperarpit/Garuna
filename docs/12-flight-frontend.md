# Flight frontend — flight.html

## Interface and input
The HTML contains flight canvas, heads-up display, pilot controls, telemetry, security event stream and sidebar minimap. The JS injects the control token into requests, maps KeyboardEvent codes to allowed controls, holds pressed keys in a Set and sends them about every 70 ms. Blur and visibility changes release controls. State polling targets 150 ms. The browser renders received state; cryptography happens in the backend. The test suite expects the exact `const token='...'` declaration format.

## Minimap mathematics
For own coordinates (x1,y1,z1) and peer (x2,y2,z2), dx=x2-x1, dy=y2-y1, dz=z2-z1. Horizontal range = √(dx²+dz²); 3D range = √(dx²+dy²+dz²). Example dx=30,dz=-40,dy=12 gives horizontal 50 m and 3D √2644 ≈ 51.42 m. North is negative z. Bearing = (atan2(dx,-dz) × 180/π + 360) mod 360, about 36.87° NE in that example. Map uses scale=min(width,height)/span and transforms the own drone to the center. Fit mode chooses a span covering the peer; zoom changes span. Only fresh authenticated peer telemetry is used for range. The UI checks recent state and peer timestamps (2 s and 2.5 s respectively).

## Graphics foundations
Canvas 2D uses paths and projections; WebGL uses a GPU pipeline with vertex and fragment shaders. A mesh is an array of triangles with vertex positions and normals. A vertex shader transforms positions through scaling, rotation, translation and view-projection matrix. Fragment shader computes color using normal/light dot product and distance fog. A dot product measures alignment; cross product gives a perpendicular vector; normalization divides by length. Matrix multiplication composes transformations. Perspective divides by depth to make distant objects appear smaller. Chase, tactical and FPV views use different eye/target vectors. Smoothing interpolates display position toward latest state, not a new authenticated measurement.

## Procedural terrain
The world is finite at 200×200 km. Tiles are 160 m wide; deterministic coordinate-derived seeds generate repeatable local decorations. `streamWorld` keeps a 7×7 neighborhood of tiles and removes others from its map. This is bounded streaming, not an infinite map or collision simulation. WebGL unavailable triggers Canvas 2D fallback; fallback graphics and camera behaviour are not identical.

## Practice
Manually calculate two drone ranges, explain north-up bearing and track one WebGL draw call from mesh to shader. Compare local state and interpolated positions. Expert: distinguish world-space, camera-space, clip-space and screen-space; inspect GPU performance and browser compatibility without assuming a particular frame rate.

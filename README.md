# WRONG BITS

A circuit-bent camera in the browser. Your photo is turned back into 12-bit sensor data, the switches
cross the wires, and the camera rebuilds the colours without knowing that the numbers are wrong.

![The back of a silver compact camera: a screen with a dusk scene in rainbow bands, nine labelled toggle switches and four wheels](docs/camera.jpg)

The same scene with different switches up:

![Nine versions of one scene: normal, rainbow bands, flat colour areas, slipped rows and columns of leaking charge](docs/switches.jpg)

## Install it

WRONG BITS is an app: install it from the browser menu ("Install", or "Add to Home Screen" on a phone) and it opens in its own window, also without internet. `sw.js` lists the files it keeps; it is generated, and needs a rebuild when a file is added, renamed or removed.

Run it with any static server: `python3 -m http.server 9663`

- `sensor.js`: the simulated sensor, the faults and the colour rebuild
- `scene.js`: the picture that is in the camera at the start, drawn in code
- `app.js`: switches, photo loading, live camera, saving

Photos stay on your computer. Saved PNGs are up to 4000 pixels on the long side.

It is a simulation based on how sensors work, not on the circuit of a specific camera. The idea came from
the Chromancer cameras by gork_online and glitchwerks.

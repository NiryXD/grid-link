# Grid security labs

These exercises explore the migration from RSA and the use of ML-KEM and a
pre-shared key on long-lived grid links. See the [lab notes](Labs/WRITEUP.md)
for the threat estimates and results.

- [Shor's algorithm and RSA](Labs/2_shor_harvest_now.ipynb)
- [Grover's algorithm and symmetric keys](Labs/2b_grover_symmetric_keys.ipynb)
  ([eight-element run](Labs/2b_grover_symmetric_keys_N8.ipynb))
- [Quantum teleportation circuit](Labs/3_secure_grid_link.ipynb)
- [Grid migration planner](Labs/4_grid_planner.ipynb)
- [Lattice cryptography and an ML-KEM benchmark](Labs/5_pqc_from_scratch.ipynb)

To run the notebooks locally, install `requirements.txt` and open `Labs/` in
JupyterLab. Select the qBraid SDK kernel if running cloud cells in qBraid Lab.

Open the [offline grid planner](Pitch/demo/grid_planner.html) in a browser to
explore the migration model. After installing the requirements, run
`python Pitch/demo/agile_link.py` to see secure, degraded and down outcomes.
Windows users can launch either demo from `Pitch/demo/Start_Here.bat`.

The labs were developed by UT Intelligence for the Tennessee Quantum Hackathon.

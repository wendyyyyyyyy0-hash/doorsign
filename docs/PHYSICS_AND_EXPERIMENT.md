# Physics and Experiment Backbone

## Central question

How do door-open duration and the indoor-outdoor temperature difference affect the thermal stability and recovery of the indoor environment?

## Measured quantities

- Indoor temperature: `T_in`
- Outdoor temperature: `T_out`
- Relative humidity and pressure on both sides
- Door state and door-open event duration from Node A
- Time

## Temperature difference

\[
\Delta T(t)=T_{in}(t)-T_{out}(t)
\]

## First-order recovery model

For a recovery interval after a door closes:

\[
T(t)=T_{eq}+(T_0-T_{eq})e^{-kt}
\]

where `k` is an empirical recovery-rate parameter for the tested setup.

Equivalent differential form:

\[
\frac{dT_{in}}{dt}=-k\left(T_{in}-T_{out}\right)
\]

Do not present `k` as universal. It depends on enclosure geometry, airflow, heat capacity, sensor placement, and environmental conditions.

## Cumulative thermal disturbance

Use an integral measure rather than only peak temperature change:

\[
D_T=\int_{t_0}^{t_1}\left|T_{in}(t)-T_{baseline}(t)\right|\,dt
\]

The exact baseline algorithm must be documented before comparing trials.

## Minimum experimental standard

- At least 5 repeated trials per core condition.
- Stabilize initial conditions before each trial.
- Record actual initial `Delta T`.
- Keep sensor placement fixed and documented.
- Preserve anomalous trials and label exclusion decisions.
- Fit the recovery model and inspect residuals.

## Core graph set

1. Temperature vs. time for one trial.
2. Repeated-trial overlay for one condition.
3. Thermal disturbance vs. door-open duration.
4. Thermal disturbance vs. initial `Delta T`.
5. Measured recovery vs. fitted model.
6. Residual plot.

## Claim boundary

The system measures thermal disturbance. Do not claim that it saves energy unless energy consumption is directly measured.

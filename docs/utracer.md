# uTracer Calibration Guide

## Live Measurement Safety and Behavior

The uTracer measurement dialog captures characteristic sweeps directly over Web Serial:

- Measurement settings selected in the UI (compliance limit, averaging mode, plate current range, and screen current range) are sent to the hardware in the start command and the selected averaging is used for every point.
- Measurement type configurations determine whether plate and screen currents are recorded and plotted; no separate hold-voltage or current-selection controls are shown.
- The Abort button remains enabled until aborted operation cleanup (heater off and serial sequence shutdown) completes. The setup dialog cancels its scheduled reader initialization when it is closed or destroyed, or when the page is hidden or unloaded.
- Linear and logarithmic sweeps include both minimum and maximum setpoints; sweep steps must be a whole number of at least 1 and the maximum must be greater than or equal to the minimum.
- Generated points store calibrated plate and screen currents in mA, not raw ADC counts; triode measurements store zero screen current.
- Completed measurement files are analyzed with the same parser used for imported `.utd` files before being added to the tube, so file-level constants such as screen and heater voltage are populated for circuit export.
- The heater is turned off automatically after a sweep completes or is aborted. Closing or destroying the measurement/setup dialogs, hiding or unloading the page, and disconnecting the serial port attempt a bounded safe shutdown (heater off, end command, and port close where appropriate), with a 1 s shutdown timeout on disconnect.
- Unexpected Web Serial disconnects are detected through the `navigator.serial` `disconnect` event. The connection check requires non-null `readable` and `writable` streams, pending reads and writes are cancelled with bounded cleanup, the port is closed best effort, the UI warns the user and closes the uTracer dialog so further hardware actions stop, and reconnecting from the tube editor works without reloading the page.
- Serial protocol logging is disabled by default. Enable it for debugging by setting the persisted `utracer.debug` setting (`tube_models_utracer.debug` in browser local storage) to `true`.
- Manual hardware checks (selected compliance limit enforced, calibrated current matching V/R with a known load resistor, heater voltage dropping to 0 V when navigating away, and grid DAC mapping at 0 V, the saturation offset, -4 V, and -40 V) require a real uTracer and are tracked in the validation matrix issue (#76).

## Equipment Required

- Precision digital multimeter (DMM) with ±0.1V accuracy or better
- Access to uTracer hardware connections

## Accessing Calibration

1. Open the **uTracer Setup** dialog from the main interface
2. Locate the **Calibration** section with slider controls
3. Click the **Read** button at the bottom to view live ADC readings from the uTracer

## Calibration Procedures

### 1. Power Supply Voltage Measurement Calibration

Before calibrating any other voltages, ensure the uTracer accurately measures the main power supply voltage. This is the foundation for all other calibrations since many circuits derive their references from the power supply.

#### Procedure

1. **Connect the DMM** to measure the main power supply voltage
   - Connect DMM across the power supply terminals
   - Ensure proper polarity and voltage range on the DMM
   
2. **Power on and stabilize**
   - Turn on the uTracer and allow it to warm up for 15-30 minutes
   - Let the power supply voltage stabilize under no-load conditions

3. **Open uTracer Setup**
   - Open the **uTracer Setup** dialog from the main interface
   - Click the **Read** button to obtain live ADC measurements
   - Observe the displayed power supply voltage value

4. **Compare and adjust**
   - Note the DMM reading (e.g., 210.5V)
   - Note the uTracer reading (e.g., 208.2V)
   - Adjust the **Power Supply Voltage** calibration slider until the values match
   - Click **Read** again to verify the measurement now matches the DMM
   - Fine-tune if needed until readings match within ±0.2V

5. **Verify under load** (optional but recommended)
   - Connect a moderate load (e.g., the plate load resistor from later calibrations)
   - Verify the voltage reading remains accurate under load
   - The power supply voltage may drop slightly under load; this is normal

### 2. Negative Voltage Measurement Calibration

This calibration ensures the uTracer accurately measures the boost converter output (typically -40V to -50V). The **Negative Voltage Gain** slider (0.9 to 1.1) scales the computed negative-rail reading. The default is 1.0000 and the value persists under the `utracer.calibration.negativeVoltageGain` setting (`tube_models_utracer.calibration.negativeVoltageGain` in browser local storage).

#### Procedure

1. **Connect the DMM** to measure the negative voltage supply rail on the uTracer hardware
   - Measure across the negative voltage divider (R3/R4), or capacitor C1
   
2. **Power on and stabilize**
   - Allow the uTracer to warm up for 15-30 minutes
   - Let the boost converter stabilize

3. **Open uTracer Setup**
   - Click the **Read** button to obtain live measurements
   - Observe the displayed negative voltage value in the debug section

4. **Compare and adjust**
   - Note the DMM reading (e.g., -42.3V)
   - Note the uTracer reading (e.g., -40.8V)
   - Adjust the **Negative Voltage Gain** calibration slider until the values match
   - Click **Read** again to verify the measurement now matches the DMM
   - Fine-tune if needed

### 3. Grid Voltage DAC Calibration

The grid bias is generated by a 10-bit PWM DAC. The control-grid mapping follows the uTracer GUI three-point grid calibration (`Vgrid (40V)`, `Vgrid (4V)`, and `Vgrid (sat)`), implemented as two linear ranges plus a saturation offset. The uTracer Setup dialog exposes three calibration controls:

- **Grid -40V Gain** (0.9 to 1.1, default 1.0) - scales the -40V range and the -4V calibration point (`λ40`)
- **Grid -4V Gain** (0.9 to 1.1, default 1.0) - scales the 0V to -4V range and the -4V calibration point (`λ4`)
- **Grid Saturation Voltage** (-0.2V to +0.2V, default -0.08V / -80mV) - signed saturation offset (`Vsat`) for the 0V to -4V range; the legacy GUI's `Vgrid (sat)` value 0.96 corresponds to -0.08V (its 0.9 to 1.1 slider maps to -0.2V to +0.2V)

#### DAC Mapping

For a requested control-grid voltage `Vg`:

- `Vg >= 0`: returns DAC code 0 (`[0, 0]`), grid bias off.
- `Vg < 0`, with `v = |Vg|`:
  - `0 < v <= 4V`: interpolates between `(Vsat, 0)` and `(4, 1023 * 4 / 50 * λ40 * λ4)`:
    $$n = \left\lfloor \frac{1023 \cdot 4}{50} \cdot \lambda_{40} \cdot \lambda_4 \cdot \frac{v - V_{sat}}{4 - V_{sat}} \right\rfloor$$
  - `4V < v <= 40V`: interpolates between `(4, 1023 * 4 / 50 * λ40 * λ4)` and `(40, 1023 * 40 / 50 * λ40)`:
    $$n = \left\lfloor \frac{1023 \cdot 4}{50} \cdot \lambda_{40} \cdot \lambda_4 + \left(\frac{1023 \cdot 40}{50} \cdot \lambda_{40} - \frac{1023 \cdot 4}{50} \cdot \lambda_{40} \cdot \lambda_4\right) \cdot \frac{v - 4}{40 - 4} \right\rfloor$$
  - The result is clamped to `0..1023` and sent as the 10-bit high/low byte pair.

`Vsat` is a signed voltage-axis intercept, not a magnitude threshold. The default `-0.08V` shifts the 0V to -4V segment so small negative setpoints map to nonzero codes (with default gains, `[0, 1]` just below 0V and `[0, 3]` at -0.08V). This is intentional: the grid-bias output stage saturates near 0V and cannot reach exactly 0V (the minimum output magnitude is around -50mV), so the offset compensates for that dead zone at low grid voltages. A positive `Vsat` moves the intercept above 0V and produces code 0 for `v <= Vsat`. Because of the explicit 0V guard, the code steps from `[0, 0]` at 0V to a nonzero code for negative voltages just below 0V. The two ranges meet continuously at -4V, and one 10-bit count is roughly 50mV.

#### Equipment Needed

- **High-value resistor** (1MΩ to 10MΩ, ±1% tolerance or better)
- **Precision DMM**

**Important**: To prevent grid loading and ensure accurate measurements, always connect this high-value resistor between the grid pin and cathode pin of the tube socket during calibration. This simulates the tube's grid-cathode impedance without drawing significant current.

#### Calibration Procedure

Calibrate in this order with the DMM connected between the grid pin (negative lead) and cathode pin (positive lead):

1. **Calibrate the -40V point (Grid -40V Gain)**
   - Set plate and screen to 0V to avoid tube damage
   - Apply a grid voltage of -40V and measure with the DMM
   - Adjust **Grid -40V Gain** until the DMM reads -40V
   - Verify at -5V, -10V, -15V, -25V, and -35V

2. **Calibrate the -4V point (Grid -4V Gain)**
   - Apply a grid voltage of -4V and measure with the DMM
   - Adjust **Grid -4V Gain** until the DMM reads -4V
   - Verify at -1.5V, -2.0V, -3.0V, and -4.0V

3. **Tune the low-voltage saturation offset (Grid Saturation Voltage)**
   - Start with the default -80mV (legacy 0.96)
   - Measure grid voltages between -0.2V and -1.0V (for example -0.25V, -0.5V, -0.75V, -1.0V)
   - Adjust **Grid Saturation Voltage** to minimize the error at low grid voltages without disturbing the -4V calibration point

4. **Verify the mapping with the DMM**
   - Low-voltage/saturation region: 0V, -0.08V, -0.2V, -0.5V, -1.0V. The 0V setpoint commands DAC code 0; the measured output remains near -50mV because the output stage cannot reach exactly 0V, which is expected
   - Four-volt range: -1.5V, -3.0V, -4.0V
   - Forty-volt range: -5V, -10V, -20V, -40V
   - Differences should be within ±0.1V (with the 0V limitation noted above)
   - Record the firmware version, hardware version (v3/v3+), and DMM readings in the validation matrix issue (#76); this check requires a real uTracer

### 4. Plate and Screen Voltage/Current Calibration

Accurate plate and screen voltage and current measurements are critical for tube characterization. Use a known precision resistor as a load to calibrate both voltage and current simultaneously.

#### Equipment Needed

- **Known load resistor** with the following specifications:
  - **Resistance calculation** (limiting current to 200mA):
   
    $$R_{load} ≥ \frac{V_{max}}{0.2}$$

  - **Power rating** (use at least 1.5x safety margin):
  
    $$P ≥ \frac{V_{max}^2}{R_{load}}$$

  - **Tolerance**: ±1% or better for accurate current calculations
  - **Examples**:
    - For $V_{max} = 100V$: Use $R ≥ 500Ω$, $P ≥ 20W$
    - For $V_{max} = 200V$: Use $R ≥ 1kΩ$, $P ≥ 40W$
    - For $V_{max} = 300V$: Use $R ≥ 1.5kΩ$, $P ≥ 60W$
  - **Recommended**: 1kΩ to 2kΩ, 50W wirewound resistor for general calibration work

#### Procedure

##### Plate Voltage and Current Calibration

1. **Connect the load resistor**
   - Connect the precision resistor between the plate and cathode pins
   - Note the exact resistor value (e.g., $R_{load} = 1000Ω$ measured)

2. **Set test voltage**
   - Set plate voltage to a known value (e.g., 100V)
   - Set screen to 0V
   - Apply the settings

3. **Measure voltage with DMM**
   - Measure actual voltage across the resistor (e.g., $V_{actual} = 99.2V$)
   - Calculate actual current: 
   
    $$I_{actual} = \frac{V_{actual}}{R_{load}}$$

   - Example: 

    $$\frac{99.2V}{1000Ω} = 0.0992A = 99.2mA$$

4. **Compare to uTracer readings**
   - Note uTracer plate voltage reading (e.g., 97.5V)
   - Note uTracer plate current reading (e.g., 95.0mA)
   - Adjust **Plate voltage** calibration slider until the voltages match
   - Adjust **Plate current** calibration slider until the currents match

5. **Verify at multiple voltages**
   - Test at 50V, 100V, 150V, 200V (as appropriate for your hardware)
   - Ensure both voltage and current readings remain accurate
   - Current should always equal $\frac{V_{measured}}{R_{load}}$

##### Screen Voltage and Current Calibration

Follow the same procedure as plate calibration, but:

1. Connect the load resistor to the screen grid pin instead
2. Set screen voltage to test value (e.g., 100V)
3. Keep plate at 0V and grid at cutoff
4. Measure and calculate as above
5. Apply screen voltage and current calibration factors

#### Important Considerations

- **Current accuracy verification**: The calculated current ($\frac{V}{R}$) provides a reference independent of the uTracer's current sensing circuit
- **Resistor heating**: Allow resistor to cool between measurements to maintain accuracy
- **Simultaneous calibration**: This method calibrates voltage and current together, ensuring consistency
- **Safety**: Never exceed the resistor's power rating ($P = \frac{V^2}{R}$)

### 5. Verification Procedure

After completing all calibrations, verify accuracy across the full operating range:

1. **Create a test sequence** with grid voltages:
   - 0V, -0.08V, -0.25V, -0.75V (low-voltage/saturation region)
   - -1.5V, -3.0V, -4.0V (four-volt range)
   - -5V, -10V, -15V, -25V, -35V, -40V (forty-volt range)

2. **Measure each voltage** with the DMM

3. **Compare readings**
   - Differences should be within ±0.1V
   - At 0V, confirm the output is near -50mV (minimum output magnitude) rather than a larger negative voltage
   - If not, revisit the affected range calibration

### 6. Important Notes

- **Piecewise interpolation**: The grid DAC uses two linear ranges meeting at -4V plus a signed saturation offset on the 0V to -4V range. The exact formula and default values are in Section 3; the -4V boundary belongs to the 0V to -4V range.

- **Temperature stability**: Always allow 15-30 minutes warm-up before calibrating. Temperature drift can affect readings.

- **Grid loading prevention**: Always use a 1MΩ to 10MΩ resistor between grid and cathode during grid voltage calibration. This prevents the DMM input impedance from loading the grid circuit and causing measurement errors.

- **Resistor-based calibration advantages**: 
  - Provides independent voltage and current verification using Ohm's law ($I = \frac{V}{R}$)
  - Eliminates uncertainty from current sensor calibration alone
  - Known resistor values provide traceable measurement standards
  - Single measurement setup calibrates both voltage and current

- **Current limiting**: Always ensure your load resistor limits current below 200mA to stay within uTracer specifications and prevent damage.

- **Safety**: The negative voltage boost converter can produce voltages below -40V, and plate voltages can exceed 300V. Exercise caution when measuring. Ensure load resistors have adequate power ratings.

- **Reset behavior**: Reset restores all calibration fields to the values loaded when the setup dialog opened and saves the restored values through the uTracer service.

- **Persistent storage**: All calibration values are automatically saved to browser local storage and persist across sessions.

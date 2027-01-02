// Bili Acoustic — bản dịch tiếng Anh của các bài trong src/news.js, tra theo id.
// Giữ nguyên thứ tự thẻ HTML như bài gốc (`npm run check` so hai bản).
export const NEWS = {
"nam-cham-sat-nitride-ces-2027": {
  t: "Rare-earth-free iron nitride magnets are coming to loudspeakers: what test engineers should watch",
  sum: "Niron Magnetics will show its iron nitride (Fe₁₆N₂) magnets in Scan-Speak drivers, a Samsung soundbar woofer and FaitalPRO professional drivers at CES 2027. If the material becomes widely used, production-line test limits and thermal test procedures may need to be reviewed.",
  body: `
<p>According to ecoustics.com (31 December 2026), Niron Magnetics, a company based in Minneapolis (USA), will demonstrate permanent magnets made from iron nitride, with no rare earths at all, at CES 2027 (6 to 9 January 2027, Las Vegas). The demonstration samples include Scan-Speak drivers, the woofer in a Samsung soundbar, and two prototype woofers, 8 inch and 10 inch, developed with FaitalPRO (Italy).</p>

<h4>Why this matters</h4>
<p>The article cites 2024 figures from the International Energy Agency: China accounts for about 94% of the production of sintered rare-earth magnets. The export restrictions on certain heavy rare earths since April 2025 showed how much loudspeaker makers depend on this source. Niron expects to start production in Minnesota in 2027 (up to 1,500 tons a year) and to build another plant in Alabama, with production targeted for 2029.</p>

<h4>Published specifications</h4>
<p>According to figures supplied by FaitalPRO (not independent measurements), both woofers are 8 Ω, with 300 W AES power handling, 91 dB sensitivity (1 W/1 m) and a 2.56 inch voice coil. The 8 inch version has an Fs of 45 Hz and a range of 50 Hz to 6.3 kHz. The 10 inch version has an Fs of 40 Hz and a range of 40 Hz to 2.5 kHz. Niron says the magnetic flux of its magnets stays stable as temperature changes. The article also notes that the maximum energy product of 36 MGOe is only a development target, not a verified specification of the samples on show.</p>

<h4>What it means for testing</h4>
<ul>
  <li>Changing the magnet material changes the force factor (Bl) and can shift Fs, sensitivity and Qts. A set of limits written for a speaker with neodymium magnets is hard to apply unchanged to one with iron nitride. Once samples are available, measure the Thiele/Small parameters and the frequency response again on a large enough lot before setting new limits.</li>
  <li>The promise of "flux that is stable with temperature" is worth checking yourself: measure sensitivity and Bl at room temperature, then again after a period at high power. The article points out that a hot voice coil still causes power compression, however stable the magnet is.</li>
  <li>If a supplier switches material partway through, this is a major change that needs to go through change control, with before and after compared on the same test station.</li>
</ul>
<p>There are no independent measurements yet. We will keep an eye out for test reports after CES.</p>

<h4>Source</h4>
<ul>
  <li>ecoustics.com, "Niron Magnetics Challenges China's Grip on Loudspeaker Magnets at CES 2027", 31 December 2026, <a href="https://www.ecoustics.com/news/niron-magnetics-iron-nitride-loudspeakers-ces-2027/" target="_blank" rel="noopener">https://www.ecoustics.com/news/niron-magnetics-iron-nitride-loudspeakers-ces-2027/</a></li>
</ul>
`
},
"quy-doi-db-spl-dbv-dbfs": {
  t: "dB SPL, dBV and dBFS conversion tables for test engineers",
  sum: "The three kinds of dB you meet most often at a test station, the reference level for each, and how to convert between them when reading microphone specifications.",
  body: `
<p>The decibel is not a unit of measurement. It is a logarithmic ratio against a reference level, so a dB figure only means something when you know what it is compared with. At an acoustic test station, the three that get mixed up most often are dB SPL, dBV and dBFS.</p>

<h4>Three reference levels to remember</h4>
<ul>
  <li><b>dB SPL</b> (sound pressure): the reference is 20 µPa. L = 20·log<sub>10</sub>(p / 20 µPa). A pressure of 1 Pa is about 94 dB SPL, which is why microphone calibrators usually output 94 dB.</li>
  <li><b>dBV</b> (voltage): the reference is 1 V rms. L = 20·log<sub>10</sub>(V / 1 V). A close relative is dBu, with a reference of 0.7746 V rms, so dBu = dBV + 2.2 dB.</li>
  <li><b>dBFS</b> (digital full scale): the reference is the highest level the digital converter can represent, so 0 dBFS is the ceiling and every signal has a negative value. Manufacturers may define 0 dBFS slightly differently for a sine signal, so check the definition in the documentation before comparing figures from two systems.</li>
</ul>

<h4>Quick reference tables</h4>
<table>
  <thead><tr><th>Sound pressure</th><th>dB SPL</th></tr></thead>
  <tbody>
    <tr><td>0.02 Pa</td><td>60</td></tr>
    <tr><td>0.2 Pa</td><td>80</td></tr>
    <tr><td>1 Pa</td><td>94</td></tr>
    <tr><td>2 Pa</td><td>100</td></tr>
    <tr><td>20 Pa</td><td>120</td></tr>
  </tbody>
</table>
<table>
  <thead><tr><th>Voltage (rms)</th><th>dBV</th></tr></thead>
  <tbody>
    <tr><td>1 mV</td><td>−60</td></tr>
    <tr><td>10 mV</td><td>−40</td></tr>
    <tr><td>100 mV</td><td>−20</td></tr>
    <tr><td>0.7746 V</td><td>−2.2 (equal to 0 dBu)</td></tr>
    <tr><td>1 V</td><td>0</td></tr>
  </tbody>
</table>

<h4>Three rules for mental arithmetic</h4>
<ul>
  <li>Doubling the pressure or voltage: +6 dB. Ten times: +20 dB.</li>
  <li>Doubling the power: +3 dB. Ten times: +10 dB.</li>
  <li>Adding two equal, uncorrelated noise sources: the total rises by only 3 dB. The dB figure does not double.</li>
</ul>

<h4>Using this to read microphone specifications</h4>
<p>Analog microphones usually state sensitivity in dBV/Pa, which is the output voltage in a 94 dB SPL sound field. A −38 dBV/Pa microphone gives about 12.6 mV at 94 dB SPL. To find the output at another level, just add the difference: at 114 dB SPL the output is −38 + 20 = −18 dBV, or about 126 mV.</p>
<p>Digital microphones (MEMS with PDM or I²S output) state sensitivity in dBFS at 94 dB SPL, for example −26 dBFS. This tells you there is about 26 dB left before the digital ceiling, so the microphone starts to clip at around 120 dB SPL with a sine signal.</p>
<p>When a report says "sensitivity −42 dB" without giving the reference, ask before you compare. The gap between dBV and dBu alone is 2.2 dB, enough to misjudge a whole lot.</p>
`
},
"hai-tram-hai-duong-dap-tuyen": {
  t: "Same speaker, two test stations: why the response curves differ",
  sum: "How to read the shape of the difference, so you know whether to look at the microphone, the fixture or the software settings.",
  body: `
<p>A familiar situation: the same reference speaker looks fine on station A, but on station B the response curve is off by a few dB and even touches the limit in places. Both stations are "right" in their own way. They are simply not measuring the same thing. The fastest way to find the cause is to look at the shape of the difference.</p>

<h4>Step 1: get the difference curve</h4>
<p>Measure the same golden sample on both stations, several times on each with the sample removed and refitted, take the averages and subtract one curve from the other. Do not compare two overlaid curves by eye, because the eye easily misses an even offset across the whole band.</p>

<h4>Step 2: read the shape of the difference</h4>
<ul>
  <li><b>An even offset across the whole band:</b> this usually comes from the signal chain. Check microphone sensitivity with a calibrator, then the gain, the stimulus voltage and the microphone compensation file in the software.</li>
  <li><b>A difference mainly at low frequencies:</b> suspect the air seal and the fixture. A worn gasket, a speaker that is not pressed down evenly, or a different back volume between two fixtures all change the region around and below the resonance frequency Fo.</li>
  <li><b>Ripples at high frequencies:</b> suspect microphone position and reflections. At high frequencies the wavelength is only a few centimetres, so a small error in microphone distance or angle, or a reflecting surface near the microphone, creates peaks and dips.</li>
  <li><b>A difference only in how smooth the curve is:</b> review the analysis settings, such as frequency resolution, the type of smoothing (1/3 or 1/12 octave) and the stimulus signal.</li>
</ul>

<h4>Step 3: agree on what must be identical</h4>
<ul>
  <li>The distance and angle between microphone and speaker, set with a positioning jig instead of by eye.</li>
  <li>The same configuration file: stimulus level, signal, resolution, smoothing and microphone compensation file.</li>
  <li>Microphone calibration at the start of each shift, written in a log, so you see which microphone is drifting before it causes an offset.</li>
  <li>Regular checks of the fixture's gaskets and contact surfaces, because these parts wear with every open and close.</li>
</ul>

<p>If the two stations agree on all of the above and a small, stable difference remains, you can correct each station with a compensation curve based on the golden sample. Do this last, once you understand why the difference exists. Otherwise the correction will hide a fault that is growing.</p>
`
},
"tieng-on-nen-hop-cach-am": {
  t: "Background noise in an acoustic test box: how to measure it and how low is low enough",
  sum: "How to measure background noise under real production conditions, and why a 10 dB margin is not enough for THD and Rub & Buzz.",
  body: `
<p>An acoustic test box reduces the noise around it, but it does not bring it down to zero. The practical question is not whether the box is sealed. It is whether the remaining noise is low enough compared with what you are measuring.</p>

<h4>Measuring background noise properly</h4>
<ul>
  <li>Use the same microphone, the same signal chain and the same analysis settings that the station uses to test products.</li>
  <li>Close the box as you would in production and play no signal through the speaker. The simplest way is to run a step that only records, with no stimulus.</li>
  <li>Keep the production environment as it is: fans, conveyors, compressed air and neighbouring machines all running. Noise measured while the line is stopped usually looks better than reality.</li>
  <li>Repeat the measurement at several times in a shift and on several shifts, because noise sources change with what the workshop is doing.</li>
</ul>

<h4>How low is low enough</h4>
<p>With two uncorrelated sources, if the signal is 10 dB above the noise, the noise raises the result by about 0.4 dB. At 20 dB apart, the error is only about 0.04 dB. That is why 10 dB at every frequency of interest is the minimum margin commonly used for response and sensitivity, and more is better.</p>
<p>One point is often missed: for THD and Rub &amp; Buzz, what you must compare with the noise is the harmonics and the distortion sounds, not the main signal. A THD of 1% means the distortion is 40 dB below the main signal. If the background noise is only 30 dB below the main signal, the station will report high distortion even when the speaker is good. This is a common source of false failures on the line.</p>

<h4>Reading the noise spectrum to find the source</h4>
<ul>
  <li><b>Very low frequencies:</b> usually vibration travelling through the bench, the floor and the machine frame. Use vibration-damping pads and keep the box off the conveyor.</li>
  <li><b>Sharp lines at 50 Hz and its multiples:</b> electrical interference from the mains. Check the grounding and the routing of the signal cables.</li>
  <li><b>A broad band at mid frequencies:</b> fans, compressed air, voices. Check for gaps at the box door, cable holes and gaskets.</li>
  <li><b>Intermittent knocks and hisses:</b> pneumatic valves, or the clamping mechanism of this station or the one next to it.</li>
</ul>

<p>If you have dealt with the noise sources and it is still not enough, two options remain: raise the stimulus level within what the speaker can handle, or measure for longer and average. Both have a cost, a hotter speaker or a longer cycle time, so weigh them against the output of the line.</p>
`
},
"chon-diem-tan-so-grr": {
  t: "Notes: choosing frequency points for a GRR study on a response curve",
  sum: "A response is a curve, but Gage R&R needs single numbers. Which points should you choose so that the GRR result reflects the real pass/fail decision?",
  body: `
<p>Gage R&amp;R was designed for characteristics that are a single number, while an acoustic test station returns a whole response curve with hundreds of points. So before you calculate %GRR, you have to choose a few characteristics to represent it. Choose badly and the result can look excellent while the station still rejects good units.</p>

<h4>Points worth choosing</h4>
<ul>
  <li><b>The points that decide pass or fail:</b> look at production data to see where the curves usually come closest to the limits. That is where the repeatability of the system directly affects the reject rate.</li>
  <li><b>One point in each frequency region:</b> low, mid and high frequencies are affected by different sources of variation, so you need at least one point in each region.</li>
  <li><b>Points that are sensitive to how the part is fitted:</b> the region around Fo is sensitive to the air seal, and the high frequencies are sensitive to microphone position. Include these so that the GRR reflects the operator's part of the work.</li>
  <li><b>The parameters the station really uses to judge:</b> average sensitivity over a band, Fo, and THD at the test frequency.</li>
</ul>

<h4>What to avoid</h4>
<ul>
  <li>A point right on a narrow, steep peak or dip: a slight shift of the curve along the frequency axis makes the value at that point jump. In these regions, use the average over a small band instead of a single point.</li>
  <li>Reporting only the largest %GRR or the average of all points. Report each point separately, so you can see which frequency region has the problem.</li>
</ul>

<h4>Designing the study and reading the result</h4>
<ul>
  <li>A common layout is 10 samples, 3 operators and 3 measurements per operator. The samples should cover the real range of variation of the product, not only good-looking units.</li>
  <li>Remove and refit the sample between measurements. At an acoustic station, placing the speaker in the fixture is usually the largest source of variation, and measuring repeatedly without removing it will hide that.</li>
  <li>When you calculate %GRR against tolerance, use the actual test limits at that frequency point.</li>
  <li>According to the AIAG MSA guidelines: a %GRR below 10% is acceptable, from 10% to 30% may be acceptable depending on the importance of the application and the cost of improvement, and above 30% is not acceptable. The number of distinct categories (ndc) should be 5 or more.</li>
</ul>

<p>A poor GRR result in just one frequency region often points straight to the cause: if it is poor at low frequencies, check the seal of the fixture; if it is poor at high frequencies, check how the microphone and speaker are positioned.</p>
`
},
"rub-buzz-bon-nguyen-nhan-linh-kien": {
  t: "Rub & Buzz: four common causes on the component side",
  sum: "Four kinds of mechanical fault in a speaker that cause rubbing and buzzing, and how to tell them from false failures caused by the station.",
  body: `
<p>Rub &amp; Buzz is the general name for rubbing, buzzing and crackling sounds that the ear can hear but that ordinary THD figures do not fully show. Before you conclude that a component is faulty, make sure the fault does not come from the test station. After that, most cases fall into one of the four groups below.</p>

<h4>1. The voice coil rubs in the magnetic gap</h4>
<p>The coil is off centre because it was glued off centre, because the spider or surround is deformed, or because the coil itself has swollen. The fault is usually clearest at low frequencies, around and below Fo, where the diaphragm moves the most. The rubbing is very repeatable: measure again and it is still there in the same frequency region.</p>

<h4>2. Foreign particles in the magnetic gap</h4>
<p>Dust, iron filings or bits of glue get into the gap. Iron filings are especially troublesome because the magnet holds them in place. The sound is usually irregular, comes and goes, and may change after you tap the speaker lightly or turn it over.</p>

<h4>3. Lead wires that touch or vibrate</h4>
<p>The wires from the coil to the speaker terminals are too tight, too slack or badly routed, and touch the diaphragm or the frame when the diaphragm moves. The fault often appears in one particular frequency band, where the wire resonates.</p>

<h4>4. Uneven or failed glue joints</h4>
<p>The joint between diaphragm and surround, between surround and frame, or around the dust cap is not sealed. The loose part vibrates with the diaphragm and buzzes. This kind of fault often comes with large differences between glue lots or a change in curing conditions.</p>

<h4>Telling component faults from false failures at the station</h4>
<ul>
  <li>Remove the part, refit it and measure again. If the fault disappears, the cause is more likely to be the fitting or a vibrating fixture than the component.</li>
  <li>Listen by ear with a slow sweep through the frequency region that failed. Real rubbing in a component can usually be heard.</li>
  <li>Measure the station's background noise right afterwards. High noise during the measurement is the most common source of false failures.</li>
  <li>Record the failing frequency region for each sample. Once you have enough samples, the region that keeps coming back will point to the group of causes to report to the component supplier.</li>
</ul>
`
},
"micro-do-troi-do-nhay": {
  t: "Measurement microphone sensitivity drift: spotting it early",
  sum: "Measurement microphones drift slowly, so it is hard to notice. These signs in the data and these checking habits help you catch it before it spoils a whole lot.",
  body: `
<p>Measurement microphones rarely fail suddenly. More often their sensitivity drifts a little each day, small enough that nobody notices but large enough to pull the whole sensitivity distribution of your product to one side.</p>

<h4>Signs in the data</h4>
<ul>
  <li>The golden sample measured at the start of each shift moves steadily in the same direction over several days, and by almost the same amount across the whole band.</li>
  <li>Sensitivity rejects increase on one side, above the upper limit or below the lower limit, while other stations running the same lot are normal.</li>
  <li>The station's average sensitivity gradually separates from the other stations on a chart over time.</li>
  <li>A check with the 94 dB calibrator gives a different result from the last recorded one, even though it is still within the threshold.</li>
</ul>

<h4>Common causes</h4>
<ul>
  <li>The microphone diaphragm has collected dust or moisture, or was touched during cleaning or installation.</li>
  <li>Impact: a dropped microphone, a clamp that is too tight, or a box lid slammed shut.</li>
  <li>An unstable preamplifier, power supply or polarisation voltage.</li>
  <li>Poor contact in cables and connectors, causing offsets or intermittent readings.</li>
  <li>Long periods of high humidity where the station stands.</li>
</ul>

<h4>Habits that help you catch it early</h4>
<ul>
  <li>Check with the calibrator at the start of every shift and write down the value, not just pass or fail. Only a series of figures shows a trend.</li>
  <li>Plot the value on a chart over time and set a warning threshold well below the product's sensitivity tolerance, so you have time to act before products are affected.</li>
  <li>Remember that a calibrator usually checks only at 1 kHz. A damaged diaphragm can change the high frequencies while 1 kHz still reads correctly, so compare regularly with a golden sample across the whole band, or send the microphone for calibration.</li>
  <li>The calibrator itself also needs regular calibration. Otherwise every later check rests on a wrong reference.</li>
</ul>
`
}
};

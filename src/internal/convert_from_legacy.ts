import { _, Integer, NBT } from 'sandstone'

const A_COEFFICIENTS = {
    c3: -2.80766e-17,  // x^3 coefficient
    c2: 9.46699e-12,   // x^2 coefficient
    c1: 0.00111032,     // x coefficient
    c0: 0.0029221       // constant term
}

const B_COEFFICIENTS = {
    c3: -3.45369e-14,  // x^3 coefficient
    c2: -2.3066e-10,   // x^2 coefficient
    c1: 0.00112498,     // x coefficient
    c0: 0.208278        // constant term
}

/** Calculates y from Equation B: y = c3*x^3 + c2*x^2 + c1*x + c0 */
function calculate_y_from_equation_b(xB: number): number {
    const { c3, c2, c1, c0 } = B_COEFFICIENTS
    return c3 * xB**3 + c2 * xB**2 + c1 * xB + c0
}

/** Calculates y from Equation A (function to invert) */
function equation_a(xA: number): number {
    const { c3, c2, c1, c0 } = A_COEFFICIENTS
    return c3 * xA**3 + c2 * xA**2 + c1 * xA + c0
}

/** Calculates the first derivative of Equation A (required for Newton's method) */
function derivative_equation_a(xA: number): number {
    const { c3, c2, c1 } = A_COEFFICIENTS
    return 3 * c3 * xA**2 + 2 * c2 * xA + c1
}

/** Numerically finds the xA that produces a target Y-value using Newton's Method. */
function inverse_equation_a(yTarget: number, initialGuess: number = 0, tolerance: number = 1e-6, maxIterations: number = 50): number | null {
    let x = initialGuess
    for (let i = 0; i < maxIterations; i++) {
        const f_x = equation_a(x) - yTarget
        const f_prime_x = derivative_equation_a(x)

        if (Math.abs(f_x) < tolerance) {
            return x
        }

        if (Math.abs(f_prime_x) < 1e-10) {
            return null
        }

        x = x - f_x / f_prime_x
    }
    return null
}

/** Main accurate conversion function: xB -> yB -> xA */
function convert_xb_to_xa(xB: number): number {
    const yTarget = calculate_y_from_equation_b(xB)
    // Use an informed guess based on the near-linear behavior: x_A approx (y_target - c0) / c1
    const initialGuess = (yTarget - A_COEFFICIENTS.c0) / A_COEFFICIENTS.c1
    const xA = inverse_equation_a(yTarget, initialGuess)

    // Fallback/boundary handling for the accurate function
    if (xA === null) {
        // Log an error or return a default/clamped value if Newton's method fails
        // For these specific equations, it should not fail.
        console.error(`Newton's method failed for xB=${xB}.`)
        return 1 // Default to a safe value
    }
    return xA
}

const NUM_BUCKETS = 32
const RANGE_PER_BUCKET = 2000 // (64000 / 32)
const FIXED_DIVISOR = 1000000

/**
 * Linear approximation segments for converting from the legacy end crystal method's cubic regression
 * to the current cubic regression, keyed by bucket index (`floor((|x_b| - 1) / 2000)`).
 *
 * Each bucket holds `[multiplier, divisor, adder]` such that
 * `x_a = round((x_b * multiplier / divisor) + adder)`.
 *
 * Cubic regression algorithms generated on [Desmos](https://www.desmos.com/calculator/ocv67a9p3z), newtonian conversion and slope calculations [here](https://discord.com/channels/154777837382008833/1221689674611818556/1439382129304928488)
 */
const bucket_params = new Map<number, readonly [multiplier: number, divisor: number, adder: number]>()

for (let i = 0; i < NUM_BUCKETS; i++) {
    // Define the x_B range for the current bucket
    const xB_start = i * RANGE_PER_BUCKET + 1
    const xB_end = (i + 1) * RANGE_PER_BUCKET

    // Calculate the 'true' x_A values at the start and end of the bucket
    const xA_start = convert_xb_to_xa(xB_start)
    const xA_end = convert_xb_to_xa(xB_end)

    // Calculate Slope (m)
    const delta_xA = xA_end - xA_start
    const delta_xB = xB_end - xB_start // Always 1999

    const slope = delta_xA / delta_xB

    // Calculate Intercept (c)
    // c = xA_start - m * xB_start
    const intercept = xA_start - slope * xB_start

    // Convert the slope and intercept into the required integer format:
    // x_a = round((x_b * multiplier / divisor) + adder)

    // Multiplier: The slope scaled by the fixed divisor
    const multiplier = Math.round(slope * FIXED_DIVISOR)

    // Adder: The intercept, rounded to the nearest integer
    const adder = Math.round(intercept)

    bucket_params.set(i, [multiplier, FIXED_DIVISOR, adder])
}

export const legacy_convert = _.Math(Integer, (_, crystal: Integer) => {
    _.if(_.not(crystal.equals(NBT.int(0))), () => {
        _.switch(
            _.divide(_.subtract(_.abs(crystal), NBT.int(1)), NBT.int(RANGE_PER_BUCKET)),
            [
                ...Array.from(bucket_params, ([bucket, [multiplier, divisor, adder]]) => ['case', bucket, () => _.return(
                    _.multiply([
                        _.sign(crystal),
                        _.integer(_.round(_.add([
                            _.divide(_.multiply([_.float(_.abs(crystal)), multiplier]), divisor),
                            adder,
                        ])))
                    ])
                )] as const),
                ['default', () => _.return(_.integer(0))],
            ]
        )
    }).else(() => _.return(_.integer(0)))
})

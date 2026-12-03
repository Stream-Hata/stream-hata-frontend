import { createWheelSectors, wheelTargetRotation } from './wheel-spinner-geometry';

describe('wheel spinner geometry', () => {
	it('maps each participant chance to a proportional sector angle', () => {
		const sectors = createWheelSectors(
			[
				{ id: 'small', label: 'Small', color: '#000000', chance: 25 },
				{ id: 'large', label: 'Large', color: '#ffffff', chance: 75 },
			],
			() => false,
		);

		expect(sectors[0].end - sectors[0].start).toBeCloseTo(90);
		expect(sectors[1].end - sectors[1].start).toBeCloseTo(270);
		expect(sectors.map((sector) => sector.chance)).toEqual([25, 75]);
	});

	it('uses equal sector sizes if no positive chances are provided', () => {
		const sectors = createWheelSectors(
			[
				{ id: 'a', label: 'A', color: '#000000', chance: 0 },
				{ id: 'b', label: 'B', color: '#ffffff', chance: Number.NaN },
			],
			() => false,
		);

		expect(sectors[0].end - sectors[0].start).toBeCloseTo(180);
		expect(sectors[1].end - sectors[1].start).toBeCloseTo(180);
	});

	it('lands the chosen sector center under the pointer after forward rotations', () => {
		const current = 47;
		const mid = 132;
		const target = wheelTargetRotation(current, mid, 5);

		expect(target).toBeGreaterThan(current);
		expect((target + mid + 90) % 360).toBeCloseTo(0);
	});
});

export interface WheelSectorInput {
	id: string;
	label: string;
	color: string;
	chance: number;
}

export interface WheelSector extends WheelSectorInput {
	index: number;
	start: number;
	end: number;
	mid: number;
	textColor: string;
	path: string;
	labelX: number;
	labelY: number;
}

export function createWheelSectors(
	items: WheelSectorInput[],
	isLightColor: (color: string) => boolean,
): WheelSector[] {
	if (!items.length) {
		return [];
	}

	const weights = items.map((item) => (Number.isFinite(item.chance) ? Math.max(0, item.chance) : 0));
	const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
	const safeWeights = weightTotal > 0 ? weights : items.map(() => 1);
	const total = safeWeights.reduce((sum, weight) => sum + weight, 0);
	const firstSize = (safeWeights[0] / total) * 360;
	let cursor = -90 - firstSize / 2;

	return items.map((item, index) => {
		const size = (safeWeights[index] / total) * 360;
		const start = cursor;
		const end = start + size;
		const mid = start + size / 2;
		const radians = (mid * Math.PI) / 180;
		const labelRadius = 128;
		cursor = end;

		return {
			...item,
			index,
			start,
			end,
			mid,
			textColor: isLightColor(item.color) ? '#0F0817' : '#FFFFFF',
			path: wheelArcPath(200, 200, 190, start, end),
			labelX: 200 + labelRadius * Math.cos(radians),
			labelY: 200 + labelRadius * Math.sin(radians),
		};
	});
}

export function wheelTargetRotation(currentAngle: number, sectorMid: number, fullTurns = 5): number {
	const targetAtTop = -90 - sectorMid;
	const delta = ((targetAtTop - currentAngle) % 360 + 360) % 360;

	return currentAngle + Math.max(1, Math.floor(fullTurns)) * 360 + delta;
}

function wheelArcPath(cx: number, cy: number, radius: number, startAngle: number, endAngle: number): string {
	const start = wheelPolar(cx, cy, radius, startAngle);
	const end = wheelPolar(cx, cy, radius, endAngle);
	const largeArc = endAngle - startAngle > 180 ? 1 : 0;

	return `M ${cx} ${cy} L ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
}

function wheelPolar(cx: number, cy: number, radius: number, angle: number): { x: number; y: number } {
	const radians = (angle * Math.PI) / 180;

	return {
		x: cx + radius * Math.cos(radians),
		y: cy + radius * Math.sin(radians),
	};
}

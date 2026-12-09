'use client';
import { BarChart, Bar, XAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { formatMinor } from '@/lib/finance';

export default function DayBars({
  data,
  currency,
}: {
  data: { label: string; value: number }[];
  currency: string;
}) {
  return (
    <div className="h-56 w-full" role="img" aria-label="Spending per day">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={14} />
          <Tooltip
            formatter={(v) => formatMinor(Number(v), currency)}
            contentStyle={{ fontSize: 14 }}
            cursor={{ fill: 'rgba(27,20,100,0.06)' }}
          />
          <Bar dataKey="value" fill="#1B1464" radius={[6, 6, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

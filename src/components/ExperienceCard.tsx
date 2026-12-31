import React from 'react';
import type { Experience } from '../types';

interface ExperienceCardProps {
  experience: Experience;
}

const ExperienceCard: React.FC<ExperienceCardProps> = ({ experience }) => {
  return (
    <div className="relative pl-8 border-l-2 border-slate-200/90">
      <div className="absolute -left-[9px] top-6 w-4 h-4 rounded-full bg-sky-500 border-4 border-ivory shadow-xs"></div>
      <div className="bg-white/85 rounded-2xl border border-slate-200/90 shadow-sm p-6 hover:border-sky-400/60 transition-colors">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-2xl font-bold text-slate-800">{experience.company}</h3>
          <span className="px-3 py-1 rounded-full bg-sky-500/10 text-sky-700 border border-sky-500/20 text-xs font-mono font-semibold">{experience.period}</span>
        </div>
        <div className="text-sky-600 font-bold mb-4">{experience.role}</div>
        <p className="text-slate-600 mb-5 leading-relaxed">
          {experience.description}
        </p>
        <div className="flex flex-wrap gap-2">
          {experience.tags.map(tag => (
            <span key={tag} className="px-2.5 py-1 bg-slate-50 border border-slate-200/90 rounded-lg text-xs font-medium text-slate-600">#{tag}</span>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ExperienceCard;

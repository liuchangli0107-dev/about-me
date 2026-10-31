// Force cache invalidation
import type { ElementType } from 'react';

export interface Experience {
  company: string;
  role: string;
  period: string;
  description: string;
  tags: string[];
}

export interface Skill {
  name: string;
  level: number;
}

export interface Education {
  degree: string;
  institution: string;
  period: string;
  description: string;
}

export interface Philosophy {
  title: string;
  description: string;
  icon: ElementType;
}

export interface Framework {
  name: string;
  description: string;
  icon: string;
}

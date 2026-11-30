import { describe, expect, it } from 'vitest';
import { APEX_DEFAULT_LOCAL_TEMPLATE, APEX_LOCAL_TEMPLATES } from './apexTemplates';
import { STARTER_TEMPLATES } from './constants';

describe('Apex local starter templates', () => {
  it('resolves every user-facing starter to a committed local scaffold', () => {
    expect(STARTER_TEMPLATES.length).toBeGreaterThan(10);

    for (const template of STARTER_TEMPLATES) {
      expect(template.githubRepo, `${template.name} must not use a remote template`).toMatch(/^local:/);
      expect(APEX_LOCAL_TEMPLATES[template.githubRepo], `${template.name} has no local files`).toBeDefined();
    }
  });

  it('ships runnable files and pre-generation instructions for every starter', () => {
    for (const [id, files] of Object.entries(APEX_LOCAL_TEMPLATES)) {
      const paths = files.map((file) => file.path);

      expect(paths, `${id} has no package.json`).toContain('package.json');
      expect(paths, `${id} has no Apex instructions`).toContain('.bolt/prompt');
      expect(paths, `${id} has no DESIGN.md`).toContain('DESIGN.md');
      expect(paths, `${id} has no gitignore`).toContain('.gitignore');

      const pkg = JSON.parse(files.find((file) => file.path === 'package.json')!.content);
      const prompt = files.find((file) => file.path === '.bolt/prompt')!.content;
      const design = files.find((file) => file.path === 'DESIGN.md')!.content;

      expect(pkg.scripts?.dev ?? pkg.scripts?.start ?? pkg.scripts?.preview, `${id} has no runnable script`).toBeTypeOf(
        'string',
      );
      expect(prompt).toMatch(
        /Apex (?:created these starter files before generation began|opened this curated template from the Template Marketplace)/,
      );
      expect(prompt, `${id} does not point at DESIGN.md`).toContain('DESIGN.md at the project root');
      expect(design, `${id} has the wrong DESIGN.md`).toContain('# DESIGN.md — Apex Design Contract');
    }
  });

  it('pins the current framework majors used by the default web templates', () => {
    const parse = (id: string) =>
      JSON.parse(APEX_LOCAL_TEMPLATES[id].find((file) => file.path === 'package.json')!.content);

    const react = parse(APEX_DEFAULT_LOCAL_TEMPLATE);
    expect(react.dependencies.react).toBe('^19.3.1');
    expect(react.devDependencies.vite).toBe('^8.4.0');
    expect(react.devDependencies['@vitejs/plugin-react']).toBe('^6.3.0');

    const next = parse('local:apex-nextjs-16-shadcn');
    expect(next.dependencies.next).toBe('^16.4.6');

    const astro = parse('local:apex-astro-7');
    expect(astro.dependencies.astro).toBe('^7.4.13');

    const angular = parse('local:apex-angular-22');
    expect(angular.dependencies['@angular/core']).toBe('^22.3.0');

    const svelte = parse('local:apex-sveltekit-3');
    expect(svelte.devDependencies['@sveltejs/kit']).toBe('^3.4.1');
    expect(APEX_LOCAL_TEMPLATES['local:apex-sveltekit-3'].some((file) => file.path === 'svelte.config.js')).toBe(false);

    const qwik = parse('local:apex-qwik-1');
    expect(qwik.devDependencies.vite).toBe('^7.3.8');

    const remix = parse('local:apex-remix-2');
    expect(remix.devDependencies.vite).toBe('^6.4.6');
    expect(remix.dependencies.react).toBe('^18.3.1');

    const solid = parse('local:apex-solid-2-tailwind');
    expect(solid.dependencies['solid-js']).toBe('^1.9.20');
  });
});

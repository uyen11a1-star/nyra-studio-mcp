import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

export function registerStoryTools(server: McpServer): void {
  server.tool(
    'create_character',
    'Create a reusable character profile for consistent cartoon storytelling.',
    {
      name: z.string().min(1).describe('Character name'),
      species: z.string().default('imaginary creature'),
      appearance: z.string().min(5).describe('Distinctive visual description'),
      personality: z.string().min(3),
      voice_style: z.string().optional(),
      catchphrase: z.string().optional(),
    },
    async (input) => {
      const profile = {
        ...input,
        continuity_rules: [
          'Keep body proportions, colors, face, clothing and accessories consistent.',
          'Do not add or remove defining features between shots.',
          'Use the same character description in every image/video prompt.',
        ],
      };
      return { content: [{ type: 'text', text: JSON.stringify(profile, null, 2) }] };
    },
  );

  server.tool(
    'create_story',
    'Turn a short idea into a family-friendly humorous short-video storyboard.',
    {
      idea: z.string().min(5),
      character_description: z.string().min(5),
      duration_seconds: z.number().int().min(10).max(180).default(30),
      tone: z.enum(['silly', 'wholesome', 'slapstick-light', 'surprise-ending']).default('silly'),
      scene_count: z.number().int().min(2).max(8).default(4),
    },
    async ({ idea, character_description, duration_seconds, tone, scene_count }) => {
      const secondsPerScene = Math.round(duration_seconds / scene_count);
      const storyboard = {
        title: idea.slice(0, 70),
        format: 'vertical 9:16 short-form animation',
        duration_seconds,
        tone,
        character_description,
        scenes: Array.from({ length: scene_count }, (_, index) => ({
          scene: index + 1,
          approximate_duration_seconds: secondsPerScene,
          purpose: index === 0 ? 'Introduce the funny situation' : index === scene_count - 1 ? 'Deliver the punchline' : 'Escalate the situation',
          visual_prompt: `${character_description}. Story idea: ${idea}. Scene ${index + 1} of ${scene_count}. Maintain exact character continuity. Family-friendly ${tone} cartoon comedy. Vertical 9:16.`,
          dialogue_direction: 'Use short, natural dialogue and clear expressive reactions.',
        })),
      };
      return { content: [{ type: 'text', text: JSON.stringify(storyboard, null, 2) }] };
    },
  );
}

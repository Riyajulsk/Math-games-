import { GoogleGenAI } from "@google/genai";

/**
 * Generates a concise mental math tip using the Gemini API.
 * Follows the latest @google/genai guidelines for initialization and content generation.
 */
export const getMathTip = async (problem: string, wrongAnswer: string): Promise<string> => {
  // Always create a new GoogleGenAI instance right before the call to ensure the latest API key is used.
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `The student is playing a math game. They were asked "${problem}" and answered "${wrongAnswer}". Provide a one-sentence, encouraging tip or mental math trick to help them solve it correctly next time. Be brief and supportive.`,
      config: {
        systemInstruction: "You are a friendly math sensei. Your goal is to provide concise, 1-sentence mental math tips for children.",
        // Disable thinking for low-latency performance on simple text tasks.
        thinkingConfig: { thinkingBudget: 0 }
      }
    });

    // Directly access the .text property from the GenerateContentResponse object.
    return response.text?.trim() || "Keep practicing! You'll get it next time.";
  } catch (error) {
    console.error("Gemini API Error:", error);
    return "Focus on the basics and keep trying! You can do it!";
  }
};
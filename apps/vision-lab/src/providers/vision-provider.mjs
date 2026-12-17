/**
 * Visual observation boundary. Implementations may inspect only the supplied
 * sanitised image and must not return catalogue IDs, nutrients, medical advice,
 * or inferred food weights.
 */
export class VisionProvider {
  get providerId() {
    throw new Error("providerId must be implemented.");
  }

  get modelId() {
    throw new Error("modelId must be implemented.");
  }

  async analyse(_image) {
    throw new Error("analyse must be implemented.");
  }
}

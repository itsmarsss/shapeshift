import { PRINT_TEMPLATES, findTemplate, type Template } from "../scene/templates";

// The templates under "Start from something", in the order they're shown.
// The keychain sits in the first row so the promise to print has a way in.
// The cabin goes last, since the story has just shown it.
export const PICK_IDS = ["solar-system", "keychain", "snowman", "house", "product", "cabin"];

export const PICKS: Template[] = PICK_IDS.map((id) => {
    const template = findTemplate(id);
    if (!template) throw new Error(`No template called ${id}`);
    return template;
});

// Things to print have holes, so their pictures wait for the library that
// cuts them; the rest can be drawn straight away.
export const forPrint = (template: Template) => PRINT_TEMPLATES.includes(template);

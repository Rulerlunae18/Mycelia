-- Existing maps keep their automatic layout until the user enables free positioning.
ALTER TABLE "Node"
    ADD COLUMN "positionX" DOUBLE PRECISION,
    ADD COLUMN "positionY" DOUBLE PRECISION,
    ADD CONSTRAINT "Node_position_pair" CHECK (
        ("positionX" IS NULL) = ("positionY" IS NULL)
    );

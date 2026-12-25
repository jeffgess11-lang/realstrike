import RAPIER from '@dimforge/rapier3d-compat';

export interface MovementConfig {
  walkSpeed: number;
  sprintSpeed: number;
  crouchSpeed: number;
  slideSpeed: number;
  slideDuration: number;
  jumpVelocity: number;
  gravity: number;
  groundAccel: number;
  airAccel: number;
  friction: number;
}

export const DEFAULT_MOVEMENT_CONFIG: MovementConfig = {
  walkSpeed: 7.5,
  sprintSpeed: 11.2,
  crouchSpeed: 4.2,
  slideSpeed: 14.5,
  slideDuration: 0.55,
  jumpVelocity: 7.8,
  gravity: 22.0,
  groundAccel: 65.0,
  airAccel: 18.0,
  friction: 10.0,
};

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  jump: boolean;
  crouch: boolean;
}

export class PlayerController {
  public readonly body: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;
  public readonly config: MovementConfig;

  public isGrounded = false;
  public isCrouching = false;
  public isSliding = false;
  public eyeHeight = 1.65;

  private velocity = { x: 0, y: 0, z: 0 };
  private slideTimer = 0;
  private slideDir = { x: 0, z: 0 };
  private jumpQueued = false;

  private readonly standEyeHeight = 1.65;
  private readonly crouchEyeHeight = 1.05;

  constructor(
    private readonly world: RAPIER.World,
    spawnPos = { x: 0, y: 2.0, z: 8 },
    config: MovementConfig = DEFAULT_MOVEMENT_CONFIG
  ) {
    this.config = config;

    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      spawnPos.x,
      spawnPos.y,
      spawnPos.z
    );
    this.body = this.world.createRigidBody(bodyDesc);

    const colliderDesc = RAPIER.ColliderDesc.capsule(0.55, 0.35);
    this.collider = this.world.createCollider(colliderDesc, this.body);
  }

  public queueJump(): void {
    this.jumpQueued = true;
  }

  public update(
    dt: number,
    input: InputState,
    yaw: number,
    characterController: RAPIER.KinematicCharacterController,
    moveSpeedMult = 1.0
  ): void {
    const clampedDt = Math.min(dt, 0.05);

    // Forward & right vectors from camera yaw
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    let moveX = 0;
    let moveZ = 0;

    if (input.forward) {
      moveX -= sinY;
      moveZ -= cosY;
    }
    if (input.backward) {
      moveX += sinY;
      moveZ += cosY;
    }
    if (input.left) {
      moveX -= cosY;
      moveZ += sinY;
    }
    if (input.right) {
      moveX += cosY;
      moveZ -= sinY;
    }

    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 0) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    // Handle slide initiation
    if (input.crouch && !this.isCrouching && this.isGrounded && input.sprint && moveLen > 0) {
      this.isSliding = true;
      this.slideTimer = this.config.slideDuration;
      this.slideDir = { x: moveX, z: moveZ };
    }

    this.isCrouching = input.crouch || this.isSliding;

    if (this.isSliding) {
      this.slideTimer -= clampedDt;
      if (this.slideTimer <= 0 || !input.crouch) {
        this.isSliding = false;
      } else {
        const t = this.slideTimer / this.config.slideDuration;
        const speed = this.config.walkSpeed + (this.config.slideSpeed - this.config.walkSpeed) * t;
        this.velocity.x = this.slideDir.x * speed;
        this.velocity.z = this.slideDir.z * speed;
      }
    }

    if (!this.isSliding) {
      const baseTargetSpeed = this.isCrouching
        ? this.config.crouchSpeed
        : input.sprint && input.forward
          ? this.config.sprintSpeed
          : this.config.walkSpeed;
      const targetSpeed = baseTargetSpeed * moveSpeedMult;

      const accel = this.isGrounded ? this.config.groundAccel : this.config.airAccel;

      if (this.isGrounded) {
        const drop = this.config.friction * clampedDt;
        const currentSpeed = Math.hypot(this.velocity.x, this.velocity.z);
        if (currentSpeed > 0) {
          const newSpeed = Math.max(0, currentSpeed - currentSpeed * Math.min(1, drop));
          const scale = newSpeed / currentSpeed;
          this.velocity.x *= scale;
          this.velocity.z *= scale;
        }
      }

      if (moveLen > 0) {
        const targetVx = moveX * targetSpeed;
        const targetVz = moveZ * targetSpeed;
        const blend = Math.min(1, accel * clampedDt * 0.15);
        this.velocity.x += (targetVx - this.velocity.x) * blend;
        this.velocity.z += (targetVz - this.velocity.z) * blend;
      }
    }

    // Jump & gravity
    if (this.isGrounded) {
      if (this.velocity.y < 0) this.velocity.y = -0.5;
      if (this.jumpQueued || input.jump) {
        this.velocity.y = this.config.jumpVelocity;
        this.isGrounded = false;
        this.isSliding = false;
      }
    } else {
      this.velocity.y -= this.config.gravity * clampedDt;
    }
    this.jumpQueued = false;

    const desiredTranslation = {
      x: this.velocity.x * clampedDt,
      y: this.velocity.y * clampedDt,
      z: this.velocity.z * clampedDt,
    };

    characterController.computeColliderMovement(this.collider, desiredTranslation);
    const corrected = characterController.computedMovement();
    this.isGrounded = characterController.computedGrounded();

    const pos = this.body.translation();
    this.body.setNextKinematicTranslation({
      x: pos.x + corrected.x,
      y: pos.y + corrected.y,
      z: pos.z + corrected.z,
    });

    // Smooth eye height transition for crouch/slide
    const targetEye = this.isCrouching ? this.crouchEyeHeight : this.standEyeHeight;
    this.eyeHeight += (targetEye - this.eyeHeight) * Math.min(1, clampedDt * 14);
  }

  public getPosition(): { x: number; y: number; z: number } {
    const t = this.body.translation();
    return { x: t.x, y: t.y, z: t.z };
  }

  public teleport(pos: { x: number; y: number; z: number }): void {
    this.velocity = { x: 0, y: 0, z: 0 };
    this.isSliding = false;
    this.body.setNextKinematicTranslation(pos);
    this.body.setTranslation(pos, true);
  }
}
